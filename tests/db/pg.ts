/**
 * Banco de TESTE isolado (Postgres real) para testes de integração, concorrência e segurança.
 *
 * - Usa CASA_TEST_PG_URL (padrão: postgres://postgres@127.0.0.1:54329/postgres) apenas para criar
 *   um banco descartável `casa_test_*`; nunca toca no projeto Supabase real.
 * - Aplica tests/db/supabase-shim.sql e TODAS as migrações de supabase/migrations, em ordem.
 * - Cada "aparelho" fala com o banco por conexões próprias, como usuário `authenticated` com o
 *   `sub` do token (auth.uid()), exatamente como o PostgREST do Supabase faz.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import type { Project } from '../../src/domain/schema'
import type { RemoteRow, SyncRemote, WriteResult } from '../../src/sync/core'

export const ADMIN_URL = process.env.CASA_TEST_PG_URL ?? 'postgres://postgres@127.0.0.1:54329/postgres'
const ROOT = join(import.meta.dirname, '..', '..')

export interface TestDb {
  name: string
  pool: pg.Pool
  admin: pg.Pool
  drop(): Promise<void>
}

export function migrationFiles(): string[] {
  return readdirSync(join(ROOT, 'supabase/migrations'))
    .filter((x) => x.endsWith('.sql'))
    .sort()
}

export async function applyMigrations(db: TestDb, files: string[]) {
  const c = await db.pool.connect()
  try {
    for (const f of files) await c.query(readFileSync(join(ROOT, 'supabase/migrations', f), 'utf8'))
  } finally {
    c.release()
  }
}

/** Cria o banco de teste. `migrations` limita quais migrações aplicar (padrão: todas). */
export async function createTestDatabase(migrations: string[] = migrationFiles()): Promise<TestDb> {
  const admin = new pg.Pool({ connectionString: ADMIN_URL, max: 2 })
  const name = `casa_test_${randomUUID().replace(/-/g, '').slice(0, 12)}`
  await admin.query(`create database ${name}`)
  const url = new URL(ADMIN_URL)
  url.pathname = `/${name}`
  const pool = new pg.Pool({ connectionString: url.toString(), max: 12 })
  const setup = await pool.connect()
  try {
    await setup.query(readFileSync(join(ROOT, 'tests/db/supabase-shim.sql'), 'utf8'))
    for (const f of migrations) await setup.query(readFileSync(join(ROOT, 'supabase/migrations', f), 'utf8'))
  } finally {
    setup.release()
  }
  return {
    name,
    pool,
    admin,
    async drop() {
      await pool.end()
      // pool.end() pode resolver antes de o servidor fechar as conexões; esperar que saiam
      // (em vez de derrubá-las com FORCE, o que gera erros não tratados nos clientes ainda encerrando).
      for (let i = 0; i < 100; i++) {
        const { rows } = await admin.query('select count(*)::int as n from pg_stat_activity where datname = $1', [name])
        if (rows[0].n === 0) break
        await new Promise((r) => setTimeout(r, 50))
      }
      await admin.query(`drop database if exists ${name} with (force)`)
      await admin.end()
    },
  }
}

export async function createUser(db: TestDb, email = `${randomUUID()}@teste.local`): Promise<string> {
  const id = randomUUID()
  await db.pool.query('insert into auth.users (id, email) values ($1, $2)', [id, email])
  return id
}

/** Executa como o usuário autenticado `uid` (ou anônimo, com uid null), numa transação própria. */
export async function asUser<T>(db: TestDb, uid: string | null, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await db.pool.connect()
  try {
    await c.query('begin')
    await c.query(`set local role ${uid ? 'authenticated' : 'anon'}`)
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? ''])
    const out = await fn(c)
    await c.query('commit')
    return out
  } catch (e) {
    await c.query('rollback').catch(() => undefined)
    throw e
  } finally {
    c.release()
  }
}

function toWrite(row: { status: WriteResult['status']; revision: string | null; last_op_id: string | null }): WriteResult {
  return { status: row.status, revision: row.revision == null ? null : Number(row.revision), lastOpId: row.last_op_id }
}

/**
 * Nuvem real (Postgres) vista por um aparelho conectado como `uid`.
 * Chama as MESMAS funções SQL que o app chama via supabase.rpc().
 */
export class PgRemote implements SyncRemote {
  calls = 0
  constructor(
    private readonly db: TestDb,
    readonly uid: string,
  ) {}

  list(): Promise<RemoteRow[]> {
    this.calls++
    return asUser(this.db, this.uid, async (c) => {
      const r = await c.query('select id, revision, deleted, updated_at, last_op_id from public.projects where user_id = $1', [this.uid])
      return r.rows.map((x) => ({ id: x.id, revision: Number(x.revision), deleted: x.deleted, updatedAt: new Date(x.updated_at).toISOString(), lastOpId: x.last_op_id }))
    })
  }
  get(id: string) {
    this.calls++
    return asUser(this.db, this.uid, async (c) => {
      const r = await c.query('select data, revision, deleted from public.projects where user_id = $1 and id = $2', [this.uid, id])
      const x = r.rows[0]
      return x ? { data: x.data, revision: Number(x.revision), deleted: x.deleted } : null
    })
  }
  push(p: Project, base: number | null, opId: string) {
    this.calls++
    return asUser(this.db, this.uid, async (c) => {
      const r = await c.query('select * from public.casa_push_project($1, $2, $3, $4, $5)', [p.id, base, p.name, JSON.stringify(p), opId])
      return toWrite(r.rows[0])
    })
  }
  remove(id: string, base: number | null, opId: string) {
    this.calls++
    return asUser(this.db, this.uid, async (c) => {
      const r = await c.query('select * from public.casa_delete_project($1, $2, $3)', [id, base, opId])
      return toWrite(r.rows[0])
    })
  }
  async uploadImage(id: string, blob: Blob, mime: string) {
    this.calls++
    const bytes = Buffer.from(await blob.arrayBuffer())
    await asUser(this.db, this.uid, (c) =>
      c.query(
        `insert into storage.objects (bucket_id, name, metadata, test_bytes) values ('project-images', $1, $2, $3)
         on conflict (bucket_id, name) do update set test_bytes = excluded.test_bytes, metadata = excluded.metadata`,
        [`${this.uid}/${id}`, JSON.stringify({ mimetype: mime, size: bytes.length }), bytes],
      ),
    )
  }
  async downloadImage(id: string) {
    this.calls++
    return asUser(this.db, this.uid, async (c) => {
      const r = await c.query(`select test_bytes, metadata from storage.objects where bucket_id = 'project-images' and name = $1`, [`${this.uid}/${id}`])
      const x = r.rows[0]
      return x ? new Blob([new Uint8Array(x.test_bytes)], { type: x.metadata?.mimetype ?? '' }) : null
    })
  }
  async deleteImages(ids: string[]) {
    this.calls++
    await asUser(this.db, this.uid, (c) => c.query(`delete from storage.objects where bucket_id = 'project-images' and name = any($1)`, [ids.map((i) => `${this.uid}/${i}`)]))
  }
}

/** Envolve uma nuvem e injeta falhas de rede. */
export class FlakyRemote implements SyncRemote {
  /** Falha (antes de chegar ao servidor) nas chamadas cujo número estiver aqui. */
  failBefore = new Set<number>()
  /** O servidor aplica, mas a resposta "se perde" nas chamadas cujo número estiver aqui. */
  loseResponse = new Set<number>()
  /** Falha todos os downloads de fotografia. */
  failImageDownloads = false
  failImageUploads = false
  n = 0
  /** Executado antes de cada chamada (para simular edições concorrentes no meio da sincronização). */
  beforeCall: ((n: number, method: string) => Promise<void>) | null = null
  constructor(private readonly inner: SyncRemote) {}

  private async wrap<T>(method: string, fn: () => Promise<T>): Promise<T> {
    const k = ++this.n
    await this.beforeCall?.(k, method)
    if (this.failBefore.has(k)) throw new Error('TypeError: Failed to fetch')
    const out = await fn()
    if (this.loseResponse.has(k)) throw new Error('TypeError: Failed to fetch (resposta perdida)')
    return out
  }
  list() {
    return this.wrap('list', () => this.inner.list())
  }
  get(id: string) {
    return this.wrap('get', () => this.inner.get(id))
  }
  push(p: Project, b: number | null, op: string) {
    return this.wrap('push', () => this.inner.push(p, b, op))
  }
  remove(id: string, b: number | null, op: string) {
    return this.wrap('remove', () => this.inner.remove(id, b, op))
  }
  uploadImage(id: string, blob: Blob, mime: string) {
    return this.wrap('uploadImage', async () => {
      if (this.failImageUploads) throw new Error('TypeError: Failed to fetch')
      return this.inner.uploadImage(id, blob, mime)
    })
  }
  downloadImage(id: string) {
    return this.wrap('downloadImage', async () => {
      if (this.failImageDownloads) throw new Error('TypeError: Failed to fetch')
      return this.inner.downloadImage(id)
    })
  }
  deleteImages(ids: string[]) {
    return this.wrap('deleteImages', () => this.inner.deleteImages?.(ids) ?? Promise.resolve())
  }
}

/**
 * Testes contra Postgres REAL (banco de teste descartável) das migrações do Supabase:
 * concorrência com requisições simultâneas, idempotência, lápides, RLS e migração de dados.
 */
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyMigrations, asUser, createTestDatabase, createUser, migrationFiles, PgRemote, type TestDb } from '../db/pg'
import { createResidenceProject } from '../../src/domain/seed'
import type { Project } from '../../src/domain/schema'

let db: TestDb
let userA: string
let userB: string

beforeAll(async () => {
  db = await createTestDatabase()
  userA = await createUser(db)
  userB = await createUser(db)
})
afterAll(async () => db?.drop())

const proj = (): Project => createResidenceProject()

describe('Servidor — controle de concorrência otimista', () => {
  it('T04: 12 envios realmente simultâneos com a mesma revisão-base → só 1 é aceito, os demais recebem conflito', async () => {
    const remote = new PgRemote(db, userA)
    const p = proj()
    expect((await remote.push(p, null, randomUUID())).status).toBe('ok')
    const variants = Array.from({ length: 12 }, (_, i) => ({ ...p, name: `versão ${i}` }))
    const results = await Promise.all(variants.map((v) => remote.push(v, 1, randomUUID())))
    const ok = results.filter((r) => r.status === 'ok')
    expect(ok).toHaveLength(1)
    expect(results.filter((r) => r.status === 'conflict')).toHaveLength(11)
    const row = await remote.get(p.id)
    expect(row?.revision).toBe(2)
    // O conteúdo gravado é exatamente o da única escrita aceita.
    const winner = variants[results.findIndex((r) => r.status === 'ok')]
    expect((row?.data as Project).name).toBe(winner.name)
  })

  it('T04b: dois aparelhos criando o mesmo projeto ao mesmo tempo → 1 insere, o outro recebe conflito', async () => {
    const remote = new PgRemote(db, userA)
    const p = proj()
    const results = await Promise.all([remote.push(p, null, randomUUID()), remote.push({ ...p, name: 'outro' }, null, randomUUID())])
    expect(results.map((r) => r.status).sort()).toEqual(['conflict', 'ok'])
  })

  it('T07: repetir a mesma operação (mesmo opId) não incrementa a revisão nem duplica', async () => {
    const remote = new PgRemote(db, userA)
    const p = proj()
    const op = randomUUID()
    const a = await remote.push(p, null, op)
    const b = await remote.push(p, null, op)
    expect(a).toEqual(b)
    const op2 = randomUUID()
    const c = await remote.push({ ...p, name: 'x' }, 1, op2)
    const d = await remote.push({ ...p, name: 'x' }, 1, op2)
    expect(c.revision).toBe(2)
    expect(d).toEqual(c)
    const rows = (await remote.list()).filter((r) => r.id === p.id)
    expect(rows).toHaveLength(1)
  })

  it('exclusão é condicional e vira lápide; o projeto excluído não é recriado por aparelho desatualizado', async () => {
    const remote = new PgRemote(db, userA)
    const p = proj()
    await remote.push(p, null, randomUUID())
    expect((await remote.remove(p.id, 7, randomUUID())).status).toBe('conflict')
    const del = await remote.remove(p.id, 1, randomUUID())
    expect(del).toMatchObject({ status: 'ok', revision: 2 })
    expect((await remote.push(p, 1, randomUUID())).status).toBe('deleted')
    expect((await remote.push(p, null, randomUUID())).status).toBe('deleted')
    const row = await remote.get(p.id)
    expect(row).toMatchObject({ deleted: true, data: null, revision: 2 })
  })

  it('exclusão simultânea a uma edição: exatamente uma das duas vence; a outra recebe conflito', async () => {
    const remote = new PgRemote(db, userA)
    const p = proj()
    await remote.push(p, null, randomUUID())
    const [edit, del] = await Promise.all([remote.push({ ...p, name: 'editado' }, 1, randomUUID()), remote.remove(p.id, 1, randomUUID())])
    const statuses = [edit.status, del.status]
    expect(statuses.filter((s) => s === 'ok')).toHaveLength(1)
    expect(statuses.some((s) => s === 'conflict' || s === 'deleted')).toBe(true)
  })

  it('rejeita documento inválido (id divergente, não-objeto, sem opId)', async () => {
    const p = proj()
    await expect(asUser(db, userA, (c) => c.query('select * from public.casa_push_project($1,$2,$3,$4,$5)', [p.id, null, 'x', JSON.stringify({ ...p, id: 'outro' }), randomUUID()]))).rejects.toThrow(/inválido/)
    await expect(asUser(db, userA, (c) => c.query('select * from public.casa_push_project($1,$2,$3,$4,$5)', [p.id, null, 'x', '[1,2]', randomUUID()]))).rejects.toThrow(/inválido/)
    await expect(asUser(db, userA, (c) => c.query('select * from public.casa_push_project($1,$2,$3,$4,$5)', [p.id, null, 'x', JSON.stringify(p), null]))).rejects.toThrow(/op_id/)
  })
})

describe('Servidor — isolamento entre contas (RLS)', () => {
  it('T09: conta B não lê, não altera e não exclui projeto da conta A (nem com acesso direto à API)', async () => {
    const a = new PgRemote(db, userA)
    const p = proj()
    await a.push(p, null, randomUUID())

    const b = new PgRemote(db, userB)
    expect(await b.get(p.id)).toBeNull()
    expect((await b.list()).some((r) => r.id === p.id)).toBe(false)
    // Leitura direta sem filtro por usuário: RLS devolve só as linhas de B.
    const all = await asUser(db, userB, (c) => c.query('select user_id from public.projects'))
    expect(all.rows.every((r) => r.user_id === userB)).toBe(true)
    // Gravação direta na tabela é proibida (só via função com controle de revisão).
    await expect(asUser(db, userB, (c) => c.query(`update public.projects set name = 'invadido' where id = $1`, [p.id]))).rejects.toThrow(/permission denied/)
    await expect(asUser(db, userB, (c) => c.query(`delete from public.projects where id = $1`, [p.id]))).rejects.toThrow(/permission denied/)
    await expect(asUser(db, userB, (c) => c.query(`insert into public.projects (user_id, id, name, data) values ($1, 'x', 'x', '{}')`, [userA]))).rejects.toThrow(/permission denied/)
    // A função de exclusão atua apenas no espaço de B: o projeto de A segue intacto.
    expect((await b.remove(p.id, 1, randomUUID())).status).toBe('missing')
    expect((await a.get(p.id))?.deleted).toBe(false)
  })

  it('T09b: usuário anônimo não lê nem grava projetos', async () => {
    await expect(asUser(db, null, (c) => c.query('select * from public.projects'))).rejects.toThrow(/permission denied/)
    const p = proj()
    await expect(asUser(db, null, (c) => c.query('select * from public.casa_push_project($1,$2,$3,$4,$5)', [p.id, null, 'x', JSON.stringify(p), randomUUID()]))).rejects.toThrow(/permission denied/)
  })

  it('T10: conta B não lê nem grava fotografias na pasta da conta A', async () => {
    const a = new PgRemote(db, userA)
    await a.uploadImage('img_privada', new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), 'image/png')
    expect(await a.downloadImage('img_privada')).not.toBeNull()

    const read = await asUser(db, userB, (c) => c.query(`select name from storage.objects where name = $1`, [`${userA}/img_privada`]))
    expect(read.rows).toHaveLength(0)
    await expect(
      asUser(db, userB, (c) => c.query(`insert into storage.objects (bucket_id, name, test_bytes) values ('project-images', $1, '\\x00')`, [`${userA}/intruso`])),
    ).rejects.toThrow(/row-level security/)
    const upd = await asUser(db, userB, (c) => c.query(`update storage.objects set test_bytes = '\\x00' where name = $1`, [`${userA}/img_privada`]))
    expect(upd.rowCount).toBe(0)
    const del = await asUser(db, userB, (c) => c.query(`delete from storage.objects where name = $1`, [`${userA}/img_privada`]))
    expect(del.rowCount).toBe(0)
    const still = await a.downloadImage('img_privada')
    expect([...new Uint8Array(await still!.arrayBuffer())]).toEqual([1, 2, 3])
  })
})

describe('Migração do banco existente', () => {
  it('T24: aplicar a migração da Fase 1.1 sobre dados existentes não perde nada', async () => {
    const files = migrationFiles()
    const legacy = await createTestDatabase(files.slice(0, 1))
    try {
      const uid = await createUser(legacy)
      const p = proj()
      // Formato antigo: upsert direto (permitido antes da Fase 1.1).
      await asUser(legacy, uid, (c) => c.query('insert into public.projects (user_id, id, name, data) values ($1, $2, $3, $4)', [uid, p.id, p.name, JSON.stringify(p)]))
      const before = await legacy.pool.query('select * from public.projects')
      await applyMigrations(legacy, files.slice(1))
      const after = await legacy.pool.query('select * from public.projects')
      expect(after.rows).toHaveLength(1)
      expect(after.rows[0].data).toEqual(before.rows[0].data)
      expect(after.rows[0].updated_at).toEqual(before.rows[0].updated_at)
      expect(Number(after.rows[0].revision)).toBe(1)
      // A partir daqui, o cliente novo consegue continuar a partir da revisão 1.
      const remote = new PgRemote(legacy, uid)
      expect((await remote.push({ ...p, name: 'novo' }, 1, randomUUID())).status).toBe('ok')
      // E o cliente antigo (upsert direto) não consegue mais sobrescrever sem controle de versão.
      await expect(asUser(legacy, uid, (c) => c.query(`update public.projects set name = 'antigo' where id = $1`, [p.id]))).rejects.toThrow(/permission denied/)
    } finally {
      await legacy.drop()
    }
  })
})

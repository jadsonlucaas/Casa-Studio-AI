/**
 * Armazenamento local em SQL (SQLite do app nativo) com o controle de sincronização da Fase 1.1.
 *
 * Fica no código compartilhado para que o app nativo use exatamente as mesmas regras da web
 * (versão local, gravação condicional, cópia em conflito, lápides) e para que possa ser testado
 * fora do aparelho (Node + SQLite) junto com o servidor real.
 * Depende só de uma interface mínima de banco (`SqlDatabase`), atendida pelo expo-sqlite.
 */
import type { Project } from '../domain/schema'
import { migrateAndValidate } from '../domain/migrations'
import { CONFLICT_SUFFIX, type ImagePayload, type LocalSyncStore, type SyncMeta } from './core'

export type SqlParam = string | number | null
export interface SqlDatabase {
  execAsync(sql: string): Promise<void>
  runAsync(sql: string, ...params: SqlParam[]): Promise<unknown>
  getFirstAsync<T>(sql: string, ...params: SqlParam[]): Promise<T | null>
  getAllAsync<T>(sql: string, ...params: SqlParam[]): Promise<T[]>
  withTransactionAsync(fn: () => Promise<void>): Promise<void>
}

/** Fotografias do aparelho, vistas pela sincronização. */
export interface SqlImageAccess<I extends ImagePayload> {
  get(id: string): Promise<I | null>
  put(id: string, projectId: string, img: I): Promise<void>
  removeProject(projectId: string): Promise<void>
}

/** Cria/atualiza as tabelas (idempotente). Projetos existentes não são alterados. */
export async function ensureSqlSchema(db: SqlDatabase) {
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      layout_label TEXT NOT NULL DEFAULT 'Original',
      parent_project_id TEXT,
      item_count INTEGER NOT NULL DEFAULT 0,
      data TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at);
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sync_meta (
      id TEXT PRIMARY KEY NOT NULL,
      revision INTEGER,
      legacy_base TEXT,
      dirty INTEGER NOT NULL DEFAULT 1,
      local_version INTEGER NOT NULL DEFAULT 0,
      deleted INTEGER NOT NULL DEFAULT 0,
      pending_op TEXT,
      image_ids TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sync_meta_dirty ON sync_meta(dirty);
    CREATE TABLE IF NOT EXISTS sync_images (id TEXT PRIMARY KEY NOT NULL);
    CREATE TABLE IF NOT EXISTS sync_image_pending (id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL);
  `)
}

interface MetaRow {
  id: string
  revision: number | null
  legacy_base: string | null
  dirty: number
  local_version: number
  deleted: number
  pending_op: string | null
  image_ids: string | null
}

function toMeta(r: MetaRow): SyncMeta {
  return {
    id: r.id,
    revision: r.revision == null ? null : Number(r.revision),
    legacyBase: r.legacy_base,
    dirty: r.dirty ? 1 : 0,
    localVersion: Number(r.local_version),
    deleted: r.deleted ? 1 : 0,
    pendingOp: r.pending_op ? (JSON.parse(r.pending_op) as SyncMeta['pendingOp']) : null,
    imageIds: r.image_ids ? (JSON.parse(r.image_ids) as string[]) : undefined,
  }
}

async function getMetaRow(db: SqlDatabase, id: string): Promise<SyncMeta | undefined> {
  const r = await db.getFirstAsync<MetaRow>('SELECT * FROM sync_meta WHERE id = ?', id)
  return r ? toMeta(r) : undefined
}

async function putMeta(db: SqlDatabase, m: SyncMeta) {
  await db.runAsync(
    `INSERT INTO sync_meta (id, revision, legacy_base, dirty, local_version, deleted, pending_op, image_ids)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET revision = excluded.revision, legacy_base = excluded.legacy_base, dirty = excluded.dirty,
       local_version = excluded.local_version, deleted = excluded.deleted, pending_op = excluded.pending_op, image_ids = excluded.image_ids`,
    m.id,
    m.revision,
    m.legacyBase ?? null,
    m.dirty,
    m.localVersion,
    m.deleted,
    m.pendingOp ? JSON.stringify(m.pendingOp) : null,
    m.imageIds ? JSON.stringify(m.imageIds) : null,
  )
}

async function putProjectRow(db: SqlDatabase, p: Project) {
  await db.runAsync(
    `INSERT INTO projects (id, name, updated_at, layout_label, parent_project_id, item_count, data)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at,
       layout_label = excluded.layout_label, parent_project_id = excluded.parent_project_id,
       item_count = excluded.item_count, data = excluded.data`,
    p.id,
    p.name,
    p.updatedAt,
    p.layout.label,
    p.layout.parentProjectId,
    p.items.length,
    JSON.stringify(p),
  )
}

const newMeta = (id: string): SyncMeta => ({ id, revision: null, legacyBase: null, dirty: 1, localVersion: 0, deleted: 0, pendingOp: null })

export interface SqlSaveResult {
  localVersion: number
  conflictCopy?: Project
}

/**
 * Grava o projeto (mesma semântica da web): incrementa a versão local e marca para envio.
 * Com `expectVersion` diferente da atual, a edição é salva como CÓPIA (nada é sobrescrito).
 */
export async function sqlSaveProject<I extends ImagePayload>(
  db: SqlDatabase,
  p: Project,
  opts: { pristine?: boolean; expectVersion?: number | null; newId: (prefix: string) => string; images?: SqlImageAccess<I> },
): Promise<SqlSaveResult> {
  let out: SqlSaveResult = { localVersion: 0 }
  let copyImages: { from: string; to: string; projectId: string }[] = []
  await db.withTransactionAsync(async () => {
    const prev = await getMetaRow(db, p.id)
    const exists = !!(await db.getFirstAsync<{ id: string }>('SELECT id FROM projects WHERE id = ?', p.id))
    if (opts.expectVersion != null && exists && prev && prev.localVersion !== opts.expectVersion) {
      const copyId = opts.newId('proj')
      const imgs = p.referenceImages.map((img) => ({ ...img, id: opts.newId('img') }))
      copyImages = p.referenceImages.map((img, i) => ({ from: img.id, to: imgs[i].id, projectId: copyId }))
      const copy: Project = { ...p, id: copyId, name: p.name.endsWith(CONFLICT_SUFFIX) ? p.name : p.name + CONFLICT_SUFFIX, referenceImages: imgs }
      await putProjectRow(db, copy)
      await putMeta(db, { ...newMeta(copyId), localVersion: 1 })
      out = { localVersion: 1, conflictCopy: copy }
      return
    }
    await putProjectRow(db, p)
    const base = prev ?? newMeta(p.id)
    const meta: SyncMeta = opts.pristine ? { ...base, dirty: 0, deleted: 0 } : { ...base, dirty: 1, deleted: 0, localVersion: base.localVersion + 1 }
    await putMeta(db, meta)
    out = { localVersion: meta.localVersion }
  })
  if (opts.images) {
    for (const c of copyImages) {
      const img = await opts.images.get(c.from)
      if (img) await opts.images.put(c.to, c.projectId, img)
    }
  }
  return out
}

/** Exclui localmente; se o projeto já esteve na nuvem, deixa uma lápide para propagar a exclusão. */
export async function sqlDeleteProject(db: SqlDatabase, id: string): Promise<void> {
  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{ data: string }>('SELECT data FROM projects WHERE id = ?', id)
    await db.runAsync('DELETE FROM projects WHERE id = ?', id)
    await db.runAsync('DELETE FROM sync_image_pending WHERE project_id = ?', id)
    const prev = await getMetaRow(db, id)
    if (!prev || (prev.revision === null && !prev.legacyBase)) {
      await db.runAsync('DELETE FROM sync_meta WHERE id = ?', id)
      return
    }
    const imageIds = row ? (JSON.parse(row.data) as Project).referenceImages.map((i) => i.id) : []
    await putMeta(db, { ...prev, dirty: 1, deleted: 1, localVersion: prev.localVersion + 1, pendingOp: null, imageIds })
  })
}

export async function sqlLocalVersion(db: SqlDatabase, id: string): Promise<number | null> {
  return (await getMetaRow(db, id))?.localVersion ?? null
}

export async function sqlPendingCount(db: SqlDatabase): Promise<number> {
  const a = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sync_meta WHERE dirty = 1')
  const b = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM sync_image_pending')
  return Number(a?.n ?? 0) + Number(b?.n ?? 0)
}

/** Adaptador SQL para o motor de sincronização compartilhado. */
export class SqlSyncStore<I extends ImagePayload> implements LocalSyncStore<I> {
  private readonly source: SqlDatabase | (() => Promise<SqlDatabase>)
  private readonly images: SqlImageAccess<I>
  /** `db` pode ser o banco aberto ou uma função que o abre sob demanda. */
  constructor(db: SqlDatabase | (() => Promise<SqlDatabase>), images: SqlImageAccess<I>) {
    this.source = db
    this.images = images
  }
  private async d(): Promise<SqlDatabase> {
    return typeof this.source === 'function' ? this.source() : this.source
  }
  async listProjectIds() {
    const db = await this.d()
    return (await db.getAllAsync<{ id: string }>('SELECT id FROM projects')).map((r) => r.id)
  }
  async loadProject(id: string) {
    const db = await this.d()
    const r = await db.getFirstAsync<{ data: string }>('SELECT data FROM projects WHERE id = ?', id)
    return r ? migrateAndValidate(JSON.parse(r.data)) : null
  }
  async listMetas() {
    const db = await this.d()
    return (await db.getAllAsync<MetaRow>('SELECT * FROM sync_meta')).map(toMeta)
  }
  async getMeta(id: string) {
    const db = await this.d()
    return getMetaRow(db, id)
  }
  async applyRemote(p: Project, revision: number, expected: number | null) {
    const db = await this.d()
    let ok = false
    await db.withTransactionAsync(async () => {
      const meta = await getMetaRow(db, p.id)
      const exists = !!(await db.getFirstAsync<{ id: string }>('SELECT id FROM projects WHERE id = ?', p.id))
      const current = exists ? (meta?.localVersion ?? 0) : null
      if (expected === null ? exists : current !== expected) return
      if (meta?.deleted) return
      await putProjectRow(db, p)
      await putMeta(db, { id: p.id, revision, legacyBase: null, dirty: 0, localVersion: (meta?.localVersion ?? 0) + 1, deleted: 0, pendingOp: null })
      ok = true
    })
    return ok
  }
  async ackPush(id: string, revision: number, pushed: number) {
    const db = await this.d()
    await db.withTransactionAsync(async () => {
      const m = await getMetaRow(db, id)
      if (!m) return
      const unchanged = m.localVersion === pushed
      await putMeta(db, { ...m, revision, legacyBase: null, dirty: unchanged ? 0 : 1, pendingOp: unchanged ? null : m.pendingOp })
    })
  }
  async setPendingOp(id: string, op: SyncMeta['pendingOp']) {
    const db = await this.d()
    await db.runAsync('UPDATE sync_meta SET pending_op = ? WHERE id = ?', op ? JSON.stringify(op) : null, id)
  }
  async setRevision(id: string, revision: number | null) {
    const db = await this.d()
    await db.runAsync('UPDATE sync_meta SET revision = ?, legacy_base = NULL WHERE id = ?', revision, id)
  }
  async removeLocal(id: string, expected: number | null) {
    const db = await this.d()
    let ok = false
    await db.withTransactionAsync(async () => {
      const meta = await getMetaRow(db, id)
      if (expected !== null && meta && meta.localVersion !== expected) return
      await db.runAsync('DELETE FROM projects WHERE id = ?', id)
      await db.runAsync('DELETE FROM sync_image_pending WHERE project_id = ?', id)
      await db.runAsync('DELETE FROM sync_meta WHERE id = ?', id)
      ok = true
    })
    if (ok) await this.images.removeProject(id)
    return ok
  }
  async forgetDeleted(id: string) {
    const db = await this.d()
    await db.runAsync('DELETE FROM sync_meta WHERE id = ? AND deleted = 1', id)
  }
  async saveNewProject(p: Project) {
    const db = await this.d()
    let created = false
    await db.withTransactionAsync(async () => {
      const exists = await db.getFirstAsync<{ id: string }>('SELECT id FROM projects WHERE id = ?', p.id)
      if (exists || (await getMetaRow(db, p.id))) return
      await putProjectRow(db, p)
      await putMeta(db, { ...newMeta(p.id), localVersion: 1 })
      created = true
    })
    return created
  }
  getImage(id: string) {
    return this.images.get(id)
  }
  putImage(id: string, projectId: string, img: I) {
    return this.images.put(id, projectId, img)
  }
  async isImageSynced(id: string) {
    const db = await this.d()
    return !!(await db.getFirstAsync<{ id: string }>('SELECT id FROM sync_images WHERE id = ?', id))
  }
  async markImageSynced(id: string) {
    const db = await this.d()
    await db.runAsync('INSERT OR IGNORE INTO sync_images (id) VALUES (?)', id)
  }
  async setImagePending(id: string, projectId: string, pending: boolean) {
    const db = await this.d()
    if (pending) await db.runAsync('INSERT OR REPLACE INTO sync_image_pending (id, project_id) VALUES (?, ?)', id, projectId)
    else await db.runAsync('DELETE FROM sync_image_pending WHERE id = ?', id)
  }
  async listPendingImages() {
    const db = await this.d()
    return (await db.getAllAsync<{ id: string; project_id: string }>('SELECT id, project_id FROM sync_image_pending')).map((r) => ({ id: r.id, projectId: r.project_id }))
  }
}

/**
 * T30 — atualização do aplicativo com projetos já existentes.
 * Simula o banco da versão anterior (Dexie v2 / SQLite v1) com a residência real e confirma
 * que a nova versão abre os dados sem perda, sem alterar medidas e sem reenviar nada à conta errada.
 */
import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { CasaDB, LEGACY_DB_NAME, spaceDbName } from '../../src/persistence/db'
import { migrateLegacyAccountData } from '../../src/store/projectActions'
import { createResidenceProject } from '../../src/domain/seed'
import { ensureSqlSchema, sqlLocalVersion, SqlSyncStore } from '../../src/sync/sqlStore'
import { NodeSqlite } from '../db/nodeSqlite'
import type { Project } from '../../src/domain/types'
import { migrateAndValidate } from '../../src/domain/migrations'

function roomArea(p: Project, name: string) {
  const r = p.rooms.find((x) => x.name.toLowerCase().startsWith(name))!
  return r
}

async function createV2Database(name: string, rows: { project: Project; meta?: { base: string | null; dirty: 0 | 1 } }[], prefs: Record<string, unknown>) {
  const old = new Dexie(name)
  old.version(1).stores({ projects: 'id, name, updatedAt', images: 'id, projectId', prefs: 'key' })
  old.version(2).stores({ syncMeta: 'id, dirty', syncImages: 'id' })
  await old.open()
  for (const { project, meta } of rows) {
    await old.table('projects').put({ id: project.id, name: project.name, updatedAt: project.updatedAt, data: project })
    await old.table('images').put({ id: `img_${project.id}`, projectId: project.id, blob: new Blob(['foto-original']), createdAt: project.createdAt })
    if (meta) await old.table('syncMeta').put({ id: project.id, base: meta.base, dirty: meta.dirty, localSavedAt: project.updatedAt, deleted: 0 })
  }
  for (const [key, value] of Object.entries(prefs)) await old.table('prefs').put({ key, value })
  old.close()
}

describe('T30: atualização com projetos existentes', () => {
  it('Dexie v2 → v3: projeto, foto e metadados preservados; base antiga vira legacyBase', async () => {
    const name = 'upgrade-t30-a'
    const p = createResidenceProject()
    await createV2Database(name, [{ project: p, meta: { base: '2026-12-10T10:00:00.000Z', dirty: 1 } }], {})
    const db = new CasaDB(name)
    const row = await db.projects.get(p.id)
    expect(JSON.stringify(row!.data)).toBe(JSON.stringify(p))
    expect(await db.images.count()).toBe(1)
    const meta = await db.syncMeta.get(p.id)
    expect(meta).toMatchObject({ id: p.id, legacyBase: '2026-12-10T10:00:00.000Z', revision: null, dirty: 1, localVersion: 1, deleted: 0 })
    expect(meta).not.toHaveProperty('base')
    db.close()
  })

  it('banco único antigo de conta conectada: projetos sincronizados vão para o espaço da conta; os nunca enviados ficam no espaço local', async () => {
    const synced = { ...createResidenceProject(), id: 'proj_sincronizado', name: 'Casa (nuvem)' }
    const localOnly = { ...createResidenceProject(), id: 'proj_so_local', name: 'Casa (só aqui)' }
    await createV2Database(LEGACY_DB_NAME, [
      { project: synced, meta: { base: '2026-12-10T10:00:00.000Z', dirty: 0 } },
      { project: localOnly },
    ], { 'sync:userId': 'user-a', lastProjectId: synced.id })

    expect(await migrateLegacyAccountData()).toBe(1)
    // Idempotente: uma segunda execução não move nada.
    expect(await migrateLegacyAccountData()).toBe(0)

    const legacy = new CasaDB(LEGACY_DB_NAME)
    const account = new CasaDB(spaceDbName('user:user-a'))
    expect((await legacy.projects.toArray()).map((r) => r.id)).toEqual([localOnly.id])
    expect((await account.projects.toArray()).map((r) => r.id)).toEqual([synced.id])
    expect(await account.images.where('projectId').equals(synced.id).count()).toBe(1)
    expect(await legacy.images.where('projectId').equals(localOnly.id).count()).toBe(1)
    // Medidas confirmadas intactas após a mudança de espaço.
    const moved = (await account.projects.get(synced.id))!.data
    expect(roomArea(moved, 'sala')).toEqual(roomArea(synced, 'sala'))
    expect(roomArea(moved, 'cozinha')).toEqual(roomArea(synced, 'cozinha'))
    expect(JSON.stringify(moved)).toBe(JSON.stringify(synced))
    legacy.close()
    account.close()
  })

  it('SQLite v1 (app nativo anterior) → esquema novo: projetos existentes ficam pendentes de envio, sem perda', async () => {
    const sql = new NodeSqlite(':memory:')
    const p = createResidenceProject()
    await sql.execAsync(`
      CREATE TABLE projects (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, updated_at TEXT NOT NULL,
        layout_label TEXT NOT NULL DEFAULT 'Original', parent_project_id TEXT, item_count INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
      CREATE TABLE meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
    `)
    await sql.runAsync('INSERT INTO projects (id, name, updated_at, item_count, data) VALUES (?, ?, ?, ?, ?)', p.id, p.name, p.updatedAt, p.items.length, JSON.stringify(p))
    await ensureSqlSchema(sql)
    await ensureSqlSchema(sql) // idempotente
    const store = new SqlSyncStore(sql, { get: async () => null, put: async () => {}, removeProject: async () => {} })
    const loaded = await store.loadProject(p.id)
    expect(loaded).toEqual(migrateAndValidate(JSON.parse(JSON.stringify(p))))
    expect(loaded!.rooms).toEqual(p.rooms)
    expect(loaded!.walls).toEqual(p.walls)
    expect(loaded!.items).toEqual(p.items)
    expect(await store.listProjectIds()).toEqual([p.id])
    // Sem metadados: o motor trata como projeto local ainda não enviado (nunca como exclusão).
    expect(await store.getMeta(p.id)).toBeUndefined()
    expect(await sqlLocalVersion(sql, p.id)).toBeNull()
  })
})

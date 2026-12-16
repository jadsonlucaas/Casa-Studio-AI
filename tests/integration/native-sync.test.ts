/**
 * T22 — web e app nativo sincronizando o MESMO projeto pelo servidor real (Postgres):
 * aparelho "web" (IndexedDB/Dexie) e aparelho "nativo" (SQLite com o armazenamento do app),
 * ambos com o motor compartilhado. Fotografias no app nativo são base64 (como no aparelho).
 */
import 'fake-indexeddb/auto'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, createUser, PgRemote, type TestDb } from '../db/pg'
import { NodeSqlite } from '../db/nodeSqlite'
import { CasaDB, DexieSyncStore, saveProject, setDatabase } from '../../src/persistence/db'
import { ensureSqlSchema, sqlDeleteProject, sqlPendingCount, sqlSaveProject, SqlSyncStore, type SqlImageAccess } from '../../src/sync/sqlStore'
import { syncOnce, type SyncRemote } from '../../src/sync/core'
import { createResidenceProject } from '../../src/domain/seed'
import { addReferenceImage, updateItem, updateWall } from '../../src/domain/operations'
import type { Project } from '../../src/domain/schema'

interface NativeImg {
  size: number
  type: string
  base64: string
}

/** Fotografias do "app": arquivos em base64 por projeto. */
class NativeFiles implements SqlImageAccess<NativeImg> {
  files = new Map<string, { projectId: string; img: NativeImg }>()
  async get(id: string) {
    return this.files.get(id)?.img ?? null
  }
  async put(id: string, projectId: string, img: NativeImg) {
    this.files.set(id, { projectId, img })
  }
  async removeProject(projectId: string) {
    for (const [k, v] of this.files) if (v.projectId === projectId) this.files.delete(k)
  }
}

/** Mesma nuvem, vista pelo app nativo (converte base64 ↔ binário no envio/recebimento). */
function nativeRemote(inner: PgRemote): SyncRemote<NativeImg> {
  return {
    list: () => inner.list(),
    get: (id) => inner.get(id),
    push: (p, b, o) => inner.push(p, b, o),
    remove: (id, b, o) => inner.remove(id, b, o),
    uploadImage: (id, img, mime) => inner.uploadImage(id, new Blob([Buffer.from(img.base64, 'base64')], { type: img.type }), mime),
    async downloadImage(id) {
      const b = await inner.downloadImage(id)
      if (!b) return null
      const buf = Buffer.from(await b.arrayBuffer())
      return { size: buf.length, type: b.type, base64: buf.toString('base64') }
    },
    deleteImages: (ids) => inner.deleteImages(ids),
  }
}

let db: TestDb
beforeAll(async () => {
  db = await createTestDatabase()
})
afterAll(async () => db?.drop())

let cloud: PgRemote
let web: CasaDB
let sqlite: NodeSqlite
let files: NativeFiles
const newId = (prefix: string) => `${prefix}_${randomUUID()}`

beforeEach(async () => {
  cloud = new PgRemote(db, await createUser(db))
  web = new CasaDB(`web-${randomUUID()}`)
  sqlite = new NodeSqlite()
  await ensureSqlSchema(sqlite)
  files = new NativeFiles()
})

const syncWeb = () => syncOnce(cloud, new DexieSyncStore(web), { newOpId: randomUUID })
const syncNative = () => syncOnce(nativeRemote(cloud), new SqlSyncStore(sqlite, files), { newOpId: randomUUID })
const nativeLoad = (id: string) => new SqlSyncStore(sqlite, files).loadProject(id)
async function webSave(p: Project) {
  setDatabase(web)
  await saveProject(p)
}

describe('T22: sincronização web ↔ app nativo', () => {
  it('projeto criado no notebook chega ao celular idêntico (medidas, paredes, portas, janelas, móveis, materiais, ambientes, bloqueios, provisórios e fotografias)', async () => {
    let p = createResidenceProject()
    p = updateWall(p, p.walls[0].id, { locked: true })
    p = { ...p, settings: { ...p.settings, structureLocked: true } }
    p = addReferenceImage(p, { id: 'img_n1', type: 'referenceImage', name: 'Sala', roomId: p.rooms[0].id, mime: 'image/jpeg', size: 4, createdAt: p.createdAt, updatedAt: p.createdAt })
    await web.images.put({ id: 'img_n1', projectId: p.id, blob: new Blob([new Uint8Array([0xff, 0xd8, 0x01, 0x02])], { type: 'image/jpeg' }) })
    await webSave(p)
    await syncWeb()
    const r = await syncNative()
    expect(r.pulled).toEqual([p.id])
    const got = await nativeLoad(p.id)
    expect(got).toEqual(p)
    expect(Buffer.from((await files.get('img_n1'))!.base64, 'base64')).toEqual(Buffer.from([0xff, 0xd8, 0x01, 0x02]))
    expect(await sqlPendingCount(sqlite)).toBe(0)
  })

  it('e vice-versa: criado e editado no celular chega ao notebook; exclusão se propaga', async () => {
    const p = updateItem(createResidenceProject(), createResidenceProject().items[0].id, {})
    const res = await sqlSaveProject(sqlite, { ...p, name: 'Feito no celular' }, { newId })
    expect(res.localVersion).toBe(1)
    await syncNative()
    await syncWeb()
    expect((await new DexieSyncStore(web).loadProject(p.id))?.name).toBe('Feito no celular')

    await sqlDeleteProject(sqlite, p.id)
    expect((await syncNative()).deletedRemote).toEqual([p.id])
    expect((await syncWeb()).deletedLocal).toEqual([p.id])
  })

  it('edição simultânea web × nativo preserva as duas versões nos dois aparelhos', async () => {
    const p = createResidenceProject()
    const item = p.items[0]
    await webSave(p)
    await syncWeb()
    await syncNative()
    await webSave(updateItem((await new DexieSyncStore(web).loadProject(p.id))!, item.id, { width: 1.11 }))
    const nat = (await nativeLoad(p.id))!
    const v = (await new SqlSyncStore(sqlite, files).getMeta(p.id))!.localVersion
    await sqlSaveProject(sqlite, updateItem(nat, item.id, { width: 2.22 }), { newId, expectVersion: v })
    await Promise.all([syncWeb(), syncNative()])
    await syncWeb()
    await syncNative()
    const webWidths = (await web.projects.toArray()).map((r) => r.data.items.find((i) => i.id === item.id)!.width).sort()
    const natIds = await new SqlSyncStore(sqlite, files).listProjectIds()
    const natWidths = (await Promise.all(natIds.map((id) => nativeLoad(id)))).map((x) => x!.items.find((i) => i.id === item.id)!.width).sort()
    expect(webWidths).toEqual([1.11, 2.22])
    expect(natWidths).toEqual([1.11, 2.22])
  })

  it('gravação no app com versão desatualizada vira cópia (não sobrescreve o que veio da nuvem)', async () => {
    const p = createResidenceProject()
    await sqlSaveProject(sqlite, p, { newId })
    const res = await sqlSaveProject(sqlite, { ...p, name: 'Editado com base antiga' }, { newId, expectVersion: 0 })
    expect(res.conflictCopy?.name).toBe('Editado com base antiga (cópia de conflito)')
    expect((await nativeLoad(p.id))?.name).toBe(p.name)
  })
})

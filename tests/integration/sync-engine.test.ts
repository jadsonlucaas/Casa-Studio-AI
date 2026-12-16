/**
 * Motor de sincronização (o mesmo usado pela web e pelo app nativo) contra Postgres REAL.
 * Cada "aparelho" tem seu próprio banco local (IndexedDB) e suas próprias conexões ao servidor.
 */
import 'fake-indexeddb/auto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestDatabase, createUser, FlakyRemote, PgRemote, type TestDb } from '../db/pg'
import { CasaDB, DexieSyncStore } from '../../src/persistence/db'
import { syncOnce, SyncCancelledError, type SyncRemote, type SyncResult } from '../../src/sync/core'
import { createResidenceProject } from '../../src/domain/seed'
import { addReferenceImage, updateItem } from '../../src/domain/operations'
import type { Project } from '../../src/domain/schema'
import { randomUUID } from 'node:crypto'

let db: TestDb
beforeAll(async () => {
  db = await createTestDatabase()
})
afterAll(async () => db?.drop())

/** Aparelho: banco local isolado + funções equivalentes às da interface. */
class Device {
  readonly local: CasaDB
  readonly store: DexieSyncStore
  constructor(name: string) {
    this.local = new CasaDB(`${name}-${randomUUID()}`)
    this.store = new DexieSyncStore(this.local)
  }
  /** Grava como a interface grava (incrementa a versão local e marca para envio). */
  async save(p: Project, opts?: { pristine?: boolean }) {
    const { setDatabase, saveProject } = await import('../../src/persistence/db')
    setDatabase(this.local)
    return saveProject(p, opts)
  }
  async remove(id: string) {
    const { setDatabase, deleteProject } = await import('../../src/persistence/db')
    setDatabase(this.local)
    await deleteProject(id)
  }
  async putImage(id: string, projectId: string, bytes: number[]) {
    await this.local.images.put({ id, projectId, blob: new Blob([new Uint8Array(bytes)], { type: 'image/png' }) })
  }
  async imageBytes(id: string) {
    const r = await this.local.images.get(id)
    return r ? [...new Uint8Array(await r.blob.arrayBuffer())] : null
  }
  load(id: string) {
    return this.store.loadProject(id)
  }
  async projects() {
    return (await this.local.projects.toArray()).map((r) => r.data)
  }
  sync(remote: SyncRemote, signal?: { aborted: boolean }): Promise<SyncResult> {
    return syncOnce(remote, this.store, { newOpId: randomUUID, signal })
  }
  async pending() {
    return (await this.local.syncMeta.where('dirty').equals(1).count()) + (await this.local.syncImagePending.count())
  }
}

let uid: string
let cloud: PgRemote
let notebook: Device
let phone: Device

beforeEach(async () => {
  uid = await createUser(db)
  cloud = new PgRemote(db, uid)
  notebook = new Device('notebook')
  phone = new Device('celular')
})
afterEach(() => {
  vi.useRealTimers()
})

const sofa = (p: Project) => p.items.find((i) => i.catalogId.includes('sofa')) ?? p.items[0]
const editWidth = (p: Project, w: number) => updateItem(p, sofa(p).id, { width: w })

describe('Sincronização contra o servidor real', () => {
  it('T01/T02: projeto criado offline fica salvo localmente e, ao reconectar, chega à nuvem e ao outro aparelho sem perdas', async () => {
    const p = editWidth(createResidenceProject(), 2.2)
    await notebook.save(p)
    expect(await notebook.load(p.id)).toEqual(p)
    const offline = new FlakyRemote(cloud)
    offline.failBefore = new Set([1, 2, 3, 4, 5])
    await expect(notebook.sync(offline)).rejects.toThrow(/fetch/i)
    expect(await notebook.pending()).toBe(1)

    const r = await notebook.sync(cloud)
    expect(r.pushed).toEqual([p.id])
    expect(await notebook.pending()).toBe(0)
    await phone.sync(cloud)
    expect(await phone.load(p.id)).toEqual(p)
  })

  it('T03: dois aparelhos editam o mesmo projeto ao mesmo tempo → as duas versões são preservadas', async () => {
    const p = createResidenceProject()
    await notebook.save(editWidth(p, 2.0))
    await notebook.sync(cloud)
    await phone.sync(cloud)

    const nbVersion = editWidth((await notebook.load(p.id))!, 2.5)
    const phVersion = editWidth((await phone.load(p.id))!, 1.7)
    await notebook.save(nbVersion)
    await phone.save(phVersion)
    // Envios realmente simultâneos.
    const [rn, rp] = await Promise.all([notebook.sync(cloud), phone.sync(cloud)])
    expect(rn.conflicts.length + rp.conflicts.length).toBe(1)
    await notebook.sync(cloud)
    await phone.sync(cloud)

    for (const dev of [notebook, phone]) {
      const widths = (await dev.projects()).map((x) => sofa(x).width).sort()
      expect(widths).toEqual([1.7, 2.5])
      expect(await dev.pending()).toBe(0)
    }
    const names = (await notebook.projects()).map((x) => x.name)
    expect(names.some((n) => n.endsWith('(cópia de conflito)'))).toBe(true)
  })

  it('T05: excluir num aparelho enquanto o outro edita → a edição é preservada como cópia e o excluído não é recriado', async () => {
    const p = editWidth(createResidenceProject(), 2.0)
    await notebook.save(p)
    await notebook.sync(cloud)
    await phone.sync(cloud)

    await notebook.remove(p.id)
    await phone.save(editWidth((await phone.load(p.id))!, 3.1))
    await notebook.sync(cloud)
    const r = await phone.sync(cloud)
    expect(r.conflicts[0]).toMatchObject({ id: p.id, reason: 'excluido_em_outro' })
    expect(await phone.load(p.id)).toBeNull()
    const kept = (await phone.projects()).find((x) => sofa(x).width === 3.1)
    expect(kept).toBeTruthy()
    expect((await cloud.get(p.id))?.deleted).toBe(true)
    await notebook.sync(cloud)
    expect((await notebook.projects()).map((x) => sofa(x).width)).toEqual([3.1])
  })

  it('T05b: excluído aqui, mas editado em outro aparelho antes → a versão editada volta (nada é perdido)', async () => {
    const p = editWidth(createResidenceProject(), 2.0)
    await notebook.save(p)
    await notebook.sync(cloud)
    await phone.sync(cloud)
    await phone.save(editWidth((await phone.load(p.id))!, 2.9))
    await phone.sync(cloud)
    await notebook.remove(p.id)
    const r = await notebook.sync(cloud)
    expect(r.conflicts[0]).toMatchObject({ id: p.id, reason: 'excluido_aqui_editado_em_outro' })
    expect(sofa((await notebook.load(p.id))!).width).toBe(2.9)
    expect((await cloud.get(p.id))?.deleted).toBe(false)
  })

  it('T06/T07: conexão cai depois que o servidor gravou (resposta perdida) → reenvio idempotente, sem conflito falso nem duplicação', async () => {
    const p = editWidth(createResidenceProject(), 2.0)
    await notebook.save(p)
    await notebook.sync(cloud)
    await notebook.save(editWidth(p, 2.4))
    const flaky = new FlakyRemote(cloud)
    flaky.loseResponse = new Set([2]) // 1 = list, 2 = push
    const r1 = await notebook.sync(flaky)
    expect(r1.errors).toHaveLength(1)
    expect(await notebook.pending()).toBe(1)
    const r2 = await notebook.sync(cloud)
    expect(r2.conflicts).toHaveLength(0)
    expect(await notebook.pending()).toBe(0)
    expect((await cloud.get(p.id))?.revision).toBe(2)
    expect((await cloud.list()).filter((x) => x.id === p.id)).toHaveLength(1)
  })

  it('T06b: resposta perdida e nova edição antes do reenvio → rebaseia na própria escrita, sem cópia de conflito', async () => {
    const p = editWidth(createResidenceProject(), 2.0)
    await notebook.save(p)
    await notebook.sync(cloud)
    await notebook.save(editWidth(p, 2.4))
    const flaky = new FlakyRemote(cloud)
    flaky.loseResponse = new Set([2])
    await notebook.sync(flaky)
    await notebook.save(editWidth(p, 2.6))
    const r = await notebook.sync(cloud)
    expect(r.conflicts).toHaveLength(0)
    expect(sofa((await cloud.get(p.id))!.data as Project).width).toBe(2.6)
    expect((await notebook.projects())).toHaveLength(1)
  })

  it('T20/T29: fotografias chegam íntegras; falha no download fica pendente e é recuperada depois', async () => {
    let p = createResidenceProject()
    p = addReferenceImage(p, { id: 'img_sala', type: 'referenceImage', name: 'Sala', roomId: p.rooms[0].id, mime: 'image/png', size: 5, createdAt: p.createdAt, updatedAt: p.createdAt })
    await notebook.putImage('img_sala', p.id, [9, 8, 7, 6, 5])
    await notebook.save(p)
    await notebook.sync(cloud)

    const flaky = new FlakyRemote(cloud)
    flaky.failImageDownloads = true
    const r1 = await phone.sync(flaky)
    expect(r1.pendingImages).toBe(1)
    expect(await phone.pending()).toBe(1)
    expect(await phone.imageBytes('img_sala')).toBeNull()

    const r2 = await phone.sync(cloud)
    expect(r2.pendingImages).toBe(0)
    expect(await phone.imageBytes('img_sala')).toEqual([9, 8, 7, 6, 5])
    expect(await phone.pending()).toBe(0)
  })

  it('T29b: falha no envio da fotografia → o projeto não é publicado sem ela e segue pendente', async () => {
    let p = createResidenceProject()
    p = addReferenceImage(p, { id: 'img_c', type: 'referenceImage', name: 'Cozinha', roomId: null, mime: 'image/png', size: 2, createdAt: p.createdAt, updatedAt: p.createdAt })
    await notebook.putImage('img_c', p.id, [1, 2])
    await notebook.save(p)
    const flaky = new FlakyRemote(cloud)
    flaky.failImageUploads = true
    const r = await notebook.sync(flaky)
    expect(r.pushed).toHaveLength(0)
    expect(r.errors).toHaveLength(1)
    expect(await cloud.get(p.id)).toBeNull()
    expect(await notebook.pending()).toBe(1)
    await notebook.sync(cloud)
    expect(await cloud.downloadImage('img_c')).not.toBeNull()
    expect(await notebook.pending()).toBe(0)
  })

  it('T21: medidas confirmadas chegam idênticas (sala 3,00×3,80; cozinha 3,00×3,30; mesa 1,30×0,80)', async () => {
    const p = createResidenceProject()
    await notebook.save({ ...p, name: 'Residência' })
    await notebook.sync(cloud)
    await phone.sync(cloud)
    const got = (await phone.load(p.id))!
    expect(got.walls).toEqual(p.walls)
    expect(got.rooms).toEqual(p.rooms)
    expect(got.openings).toEqual(p.openings)
    expect(got.items).toEqual(p.items)
  })

  it('T26: edição feita durante a sincronização é preservada e enviada depois', async () => {
    const p = editWidth(createResidenceProject(), 2.0)
    await notebook.save(p)
    await notebook.sync(cloud)
    await phone.sync(cloud)
    await phone.save(editWidth((await phone.load(p.id))!, 2.2))
    await phone.sync(cloud)

    // O notebook começa a baixar a versão do celular e, no meio, o usuário edita localmente.
    const flaky = new FlakyRemote(cloud)
    flaky.beforeCall = async (_n, method) => {
      if (method === 'get') {
        flaky.beforeCall = null
        await notebook.save(editWidth((await notebook.load(p.id))!, 1.9))
      }
    }
    await notebook.sync(flaky)
    expect(sofa((await notebook.load(p.id))!).width).toBe(1.9)
    await notebook.sync(cloud)
    await phone.sync(cloud)
    const widths = (await phone.projects()).map((x) => sofa(x).width).sort()
    expect(widths).toEqual([1.9, 2.2])
  })

  it('T28: relógios divergentes não decidem nada — nenhuma versão é descartada', async () => {
    const p = editWidth(createResidenceProject(), 2.0)
    await notebook.save(p)
    await notebook.sync(cloud)
    await phone.sync(cloud)
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2099-01-01T00:00:00Z'))
    await notebook.save(editWidth((await notebook.load(p.id))!, 2.7))
    vi.setSystemTime(new Date('2001-01-01T00:00:00Z'))
    await phone.save(editWidth((await phone.load(p.id))!, 1.6))
    vi.useRealTimers()
    await phone.sync(cloud)
    await notebook.sync(cloud)
    await phone.sync(cloud)
    for (const dev of [notebook, phone]) expect((await dev.projects()).map((x) => sofa(x).width).sort()).toEqual([1.6, 2.7])
  })

  it('cancelamento (troca de conta) interrompe a sincronização sem gravar dados parciais', async () => {
    const p = editWidth(createResidenceProject(), 2.0)
    await notebook.save(p)
    await notebook.sync(cloud)
    const signal = { aborted: false }
    const flaky = new FlakyRemote(cloud)
    flaky.beforeCall = async (n) => {
      if (n === 2) signal.aborted = true
    }
    await expect(phone.sync(flaky, signal)).rejects.toBeInstanceOf(SyncCancelledError)
    expect(await phone.projects()).toHaveLength(0)
  })

  it('cópia inicial nunca editada não é enviada', async () => {
    await notebook.save(createResidenceProject(), { pristine: true })
    const r = await notebook.sync(cloud)
    expect(r.pushed).toHaveLength(0)
    expect(await cloud.list()).toHaveLength(0)
  })

  it('dados sincronizados antes da Fase 1.1 adotam a revisão do servidor sem conflito falso', async () => {
    const p = editWidth(createResidenceProject(), 2.0)
    await notebook.save(p)
    await notebook.sync(cloud)
    const row = (await cloud.list()).find((r) => r.id === p.id)!
    // Simula o formato antigo: base = updated_at do servidor, sem revisão.
    await notebook.local.syncMeta.update(p.id, { revision: null, legacyBase: row.updatedAt, dirty: 0 })
    const r = await notebook.sync(cloud)
    expect(r.conflicts).toHaveLength(0)
    expect((await notebook.local.syncMeta.get(p.id))?.revision).toBe(row.revision)
  })
})

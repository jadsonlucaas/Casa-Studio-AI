import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { CasaDB, deleteProject, getImage, listProjects, loadProject, putImage, saveProject, setDatabase } from '../../src/persistence/db'
import { syncOnce, type SyncRemote, type WriteResult } from '../../src/sync/engine'
import { createResidenceProject } from '../../src/domain/seed'
import { addReferenceImage, updateItem } from '../../src/domain/operations'
import type { Project } from '../../src/domain/schema'
import { blobCodec, createSupabaseRemote } from '../../src/sync/supabaseRemote'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Nuvem falsa em memória que segue o MESMO protocolo do servidor (revisão + opId).
 * Os testes de concorrência real ficam em tests/integration (Postgres).
 */
class FakeRemote implements SyncRemote {
  rows = new Map<string, { data: unknown; revision: number; deleted: boolean; lastOpId: string | null; updatedAt: string }>()
  images = new Map<string, Blob>()
  private clock = 0
  private tick() {
    this.clock++
    return new Date(Date.UTC(2030, 0, 1, 0, 0, this.clock)).toISOString()
  }
  async list() {
    return [...this.rows].map(([id, r]) => ({ id, revision: r.revision, deleted: r.deleted, updatedAt: r.updatedAt, lastOpId: r.lastOpId }))
  }
  async get(id: string) {
    const r = this.rows.get(id)
    return r ? { data: structuredClone(r.data), revision: r.revision, deleted: r.deleted } : null
  }
  async push(p: Project, base: number | null, opId: string): Promise<WriteResult> {
    const r = this.rows.get(p.id)
    if (!r) {
      if (base !== null) return { status: 'missing', revision: null, lastOpId: null }
      this.rows.set(p.id, { data: structuredClone(p), revision: 1, deleted: false, lastOpId: opId, updatedAt: this.tick() })
      return { status: 'ok', revision: 1, lastOpId: opId }
    }
    if (r.lastOpId === opId) return { status: 'ok', revision: r.revision, lastOpId: opId }
    if (base === null || r.revision !== base) return { status: r.deleted ? 'deleted' : 'conflict', revision: r.revision, lastOpId: r.lastOpId }
    if (r.deleted) return { status: 'deleted', revision: r.revision, lastOpId: r.lastOpId }
    this.rows.set(p.id, { data: structuredClone(p), revision: r.revision + 1, deleted: false, lastOpId: opId, updatedAt: this.tick() })
    return { status: 'ok', revision: r.revision + 1, lastOpId: opId }
  }
  async remove(id: string, base: number | null, opId: string): Promise<WriteResult> {
    const r = this.rows.get(id)
    if (!r) return { status: 'missing', revision: null, lastOpId: null }
    if (r.lastOpId === opId || r.deleted) return { status: 'ok', revision: r.revision, lastOpId: r.lastOpId }
    if (base === null || r.revision !== base) return { status: 'conflict', revision: r.revision, lastOpId: r.lastOpId }
    this.rows.set(id, { data: null, revision: r.revision + 1, deleted: true, lastOpId: opId, updatedAt: this.tick() })
    return { status: 'ok', revision: r.revision + 1, lastOpId: opId }
  }
  async uploadImage(id: string, blob: Blob) {
    this.images.set(id, blob)
  }
  async downloadImage(id: string) {
    return this.images.get(id) ?? null
  }
}

let n = 0
const notebook = () => new CasaDB(`sync-notebook-${n}`)
const phone = () => new CasaDB(`sync-phone-${n}`)
let nb: CasaDB
let ph: CasaDB
let cloud: FakeRemote

async function on<T>(dev: CasaDB, fn: () => Promise<T>): Promise<T> {
  setDatabase(dev)
  return fn()
}

beforeEach(() => {
  n++
  nb = notebook()
  ph = phone()
  cloud = new FakeRemote()
})

function edited(p: Project, width: number): Project {
  const item = p.items[0]
  return updateItem(p, item.id, { width })
}

describe('Sincronização entre aparelhos', () => {
  it('projeto salvo no notebook aparece no celular idêntico, com fotografia', async () => {
    let p = createResidenceProject()
    p = addReferenceImage(p, { id: 'img_a', type: 'referenceImage', name: 'Sala', roomId: p.rooms[0].id, mime: 'image/png', size: 3, createdAt: p.createdAt, updatedAt: p.createdAt })
    p = edited(p, 1.11)
    await on(nb, async () => {
      await putImage('img_a', p.id, new Blob([new Uint8Array([7, 8, 9])], { type: 'image/png' }))
      await saveProject(p)
      const r = await syncOnce(cloud)
      expect(r.pushed).toEqual([p.id])
    })
    await on(ph, async () => {
      const r = await syncOnce(cloud)
      expect(r.pulled).toEqual([p.id])
      expect(await loadProject(p.id)).toEqual(p)
      const blob = await getImage('img_a')
      expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(new Uint8Array([7, 8, 9]))
    })
  })

  it('não altera medidas: o conteúdo chega exatamente igual', async () => {
    const p = edited(createResidenceProject(), 1.3) // mesa: 1,30 × 0,80 m (confirmadas)
    await on(nb, async () => {
      await saveProject(p)
      await syncOnce(cloud)
    })
    const got = await on(ph, async () => {
      await syncOnce(cloud)
      return loadProject(p.id)
    })
    expect(got).toEqual(p)
    const mesa = got!.items.find((i) => i.catalogId === 'mesa_jantar')!
    expect([mesa.width, mesa.depth]).toEqual([1.3, 0.8])
  })

  it('alterações nos dois sentidos e sem reenvio quando nada mudou', async () => {
    const p = edited(createResidenceProject(), 1.0)
    await on(nb, async () => {
      await saveProject(p)
      await syncOnce(cloud)
    })
    await on(ph, async () => {
      await syncOnce(cloud)
      await saveProject(edited((await loadProject(p.id))!, 2.0))
      expect((await syncOnce(cloud)).pushed).toEqual([p.id])
      const again = await syncOnce(cloud)
      expect(again.pushed).toEqual([])
      expect(again.pulled).toEqual([])
    })
    await on(nb, async () => {
      expect((await syncOnce(cloud)).pulled).toEqual([p.id])
      expect((await loadProject(p.id))!.items[0].width).toBe(2.0)
    })
  })

  it('cópia inicial nunca editada não é enviada', async () => {
    await on(ph, async () => {
      await saveProject(createResidenceProject(), { pristine: true })
      const r = await syncOnce(cloud)
      expect(r.pushed).toEqual([])
      expect(cloud.rows.size).toBe(0)
    })
  })

  it('exclusão se propaga para o outro aparelho', async () => {
    const p = edited(createResidenceProject(), 1.0)
    await on(nb, async () => {
      await saveProject(p)
      await syncOnce(cloud)
    })
    await on(ph, () => syncOnce(cloud))
    await on(nb, async () => {
      await deleteProject(p.id)
      expect((await syncOnce(cloud)).deletedRemote).toEqual([p.id])
    })
    await on(ph, async () => {
      expect((await syncOnce(cloud)).deletedLocal).toEqual([p.id])
      expect(await loadProject(p.id)).toBeNull()
    })
  })

  it('conflito: as duas versões são preservadas', async () => {
    const p = edited(createResidenceProject(), 1.0)
    await on(nb, async () => {
      await saveProject(p)
      await syncOnce(cloud)
    })
    await on(ph, () => syncOnce(cloud))
    await on(nb, async () => {
      await saveProject(edited(p, 1.5))
      await syncOnce(cloud)
    })
    await on(ph, async () => {
      await saveProject(edited(p, 2.5)) // editado offline, sem saber da mudança do notebook
      const r = await syncOnce(cloud)
      expect(r.conflicts.map((c) => c.id)).toEqual([p.id])
      const widths = await Promise.all((await listProjects()).map(async (row) => (await loadProject(row.id))!.items[0].width))
      expect(widths.sort()).toEqual([1.5, 2.5])
      const names = (await listProjects()).map((r) => r.name)
      expect(names.some((x) => x.endsWith('(cópia de conflito)'))).toBe(true)
    })
  })

  // Fase 1.1: o teste anterior ("ao conectar outra conta, os projetos locais são reenviados")
  // descrevia justamente a falha de isolamento apontada na auditoria e foi substituído por este.
  it('ao conectar outra conta, os projetos da conta anterior NÃO são enviados (cada conta tem seu banco)', async () => {
    const p = edited(createResidenceProject(), 1.0)
    await on(nb, async () => {
      await saveProject(p)
      await syncOnce(cloud)
    })
    const otherAccountDb = new CasaDB(`sync-outra-conta-${n}`)
    const other = new FakeRemote()
    await on(otherAccountDb, async () => {
      const r = await syncOnce(other)
      expect(r.pushed).toEqual([])
      expect(other.rows.size).toBe(0)
      expect(await listProjects()).toEqual([])
    })
  })

  it('fotografia vazia neste aparelho não trava a sincronização e avisa uma única vez', async () => {
    let p = createResidenceProject()
    p = addReferenceImage(p, { id: 'img_vazia', type: 'referenceImage', name: 'Cozinha', roomId: null, mime: 'image/jpeg', size: 0, createdAt: p.createdAt, updatedAt: p.createdAt })
    p = edited(p, 1.2)
    await on(nb, async () => {
      await putImage('img_vazia', p.id, new Blob([], { type: 'image/jpeg' }))
      await saveProject(p)
      const r1 = await syncOnce(cloud)
      expect(r1.pushed).toEqual([p.id])
      expect(r1.errors).toHaveLength(1)
      expect(r1.errors[0].message).toMatch(/Cozinha/)
      expect(cloud.images.has('img_vazia')).toBe(false)
      const r2 = await syncOnce(cloud)
      expect(r2.errors).toEqual([])
    })
    expect((cloud.rows.get(p.id)!.data as Project).items[0].width).toBe(1.2)
  })
})

describe('Envio de fotografia ao Supabase', () => {
  function fakeClient() {
    const calls: { path: string; body: unknown; opts: unknown }[] = []
    const client = {
      storage: {
        from: () => ({
          upload: async (path: string, body: unknown, opts: unknown) => {
            calls.push({ path, body, opts })
            return { error: null }
          },
        }),
      },
    } as unknown as SupabaseClient
    return { client, calls }
  }

  it('envia os bytes (ArrayBuffer), não o Blob — no Safari do iPhone o Blob chegava vazio', async () => {
    const { client, calls } = fakeClient()
    const remote = createSupabaseRemote(client, 'u1', blobCodec)
    await remote.uploadImage('img_1', new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' }), 'image/png')
    expect(calls).toHaveLength(1)
    expect(calls[0].path).toBe('u1/img_1')
    expect(calls[0].body).toBeInstanceOf(ArrayBuffer)
    expect(new Uint8Array(calls[0].body as ArrayBuffer)).toEqual(new Uint8Array([1, 2, 3]))
    expect(calls[0].opts).toMatchObject({ contentType: 'image/png', upsert: true })
  })

  it('não envia fotografia vazia ao servidor', async () => {
    const { client, calls } = fakeClient()
    const remote = createSupabaseRemote(client, 'u1', blobCodec)
    await expect(remote.uploadImage('img_2', new Blob([]), 'image/png')).rejects.toThrow(/vazia ou ilegível/)
    expect(calls).toHaveLength(0)
  })
})

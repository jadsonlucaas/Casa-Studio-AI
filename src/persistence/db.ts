import Dexie, { type Table } from 'dexie'
import type { Project } from '../domain/schema'
import { migrateAndValidate } from '../domain/migrations'
import { uid } from '../domain/factory'
import { CONFLICT_SUFFIX, type LocalSyncStore, type SyncMeta } from '../sync/core'

export interface ProjectRow {
  id: string
  name: string
  updatedAt: string
  data: Project
}

export interface ImageRow {
  id: string
  projectId: string
  blob: Blob
}

/** Controle de sincronização por projeto (ver src/sync/core.ts). */
export type SyncMetaRow = SyncMeta

export interface PrefRow {
  key: string
  value: unknown
}

/**
 * Espaços de armazenamento isolados (um banco IndexedDB por identidade):
 * - `local`: projetos criados sem conta (nome histórico do banco, preserva os dados existentes);
 * - `user:<id>`: projetos de uma conta. Uma conta nunca enxerga o banco de outra.
 */
export type SpaceId = 'local' | `user:${string}`

export const LEGACY_DB_NAME = 'casa-studio-ai'
export function spaceDbName(space: SpaceId): string {
  return space === 'local' ? LEGACY_DB_NAME : `${LEGACY_DB_NAME}::${space}`
}

/**
 * Banco local (IndexedDB). É sempre a fonte primária: o app funciona offline.
 * A sincronização opcional com a nuvem (src/sync) só ocorre com o usuário conectado.
 */
export class CasaDB extends Dexie {
  projects!: Table<ProjectRow, string>
  images!: Table<ImageRow, string>
  prefs!: Table<PrefRow, string>
  syncMeta!: Table<SyncMetaRow, string>
  /** IDs de fotografias já enviadas à nuvem (ou recebidas dela). */
  syncImages!: Table<{ id: string }, string>
  /** Fotografias que ainda não puderam ser baixadas da nuvem. */
  syncImagePending!: Table<{ id: string; projectId: string }, string>

  constructor(name = LEGACY_DB_NAME) {
    super(name)
    this.version(1).stores({
      projects: 'id, name, updatedAt',
      images: 'id, projectId',
      prefs: 'key',
    })
    this.version(2).stores({
      syncMeta: 'id, dirty',
      syncImages: 'id',
    })
    // Fase 1.1: revisão do servidor + contador local. Nenhum dado é descartado na migração.
    this.version(3)
      .stores({ syncMeta: 'id, dirty, deleted', syncImagePending: 'id, projectId' })
      .upgrade(async (tx) => {
        await tx
          .table('syncMeta')
          .toCollection()
          .modify((m: Record<string, unknown>) => {
            const base = (m.base as string | null | undefined) ?? null
            m.legacyBase = base
            m.revision = null
            m.localVersion = m.dirty ? 1 : 0
            m.pendingOp = null
            delete m.base
            delete m.localSavedAt
          })
      })
  }
}

export let db = new CasaDB()
let currentSpace: SpaceId = 'local'

export function activeSpace(): SpaceId {
  return currentSpace
}

/** Abre o banco do espaço indicado e o torna ativo (o anterior é fechado). */
export function openSpace(space: SpaceId): CasaDB {
  if (space === currentSpace && db.name === spaceDbName(space)) return db
  const prev = db
  db = new CasaDB(spaceDbName(space))
  currentSpace = space
  if (prev !== db) setTimeout(() => prev.close(), 0)
  return db
}

/** Avisado após cada alteração local (não vinda da nuvem); usado para agendar a sincronização. */
let localChangeListener: (() => void) | null = null
export function setLocalChangeListener(fn: (() => void) | null) {
  localChangeListener = fn
}

/** Usado pelos testes para isolar o banco. */
export function setDatabase(next: CasaDB, space: SpaceId = 'local') {
  db = next
  currentSpace = space
}

export class StorageWriteError extends Error {
  constructor(cause: unknown) {
    const msg = cause instanceof Error ? cause.message : String(cause)
    super(/quota/i.test(msg) ? 'Espaço de armazenamento do aparelho esgotado. Libere espaço ou exporte o projeto.' : `Falha ao gravar no armazenamento local: ${msg}`)
  }
}

export interface SaveResult {
  /** Versão local após a gravação. */
  localVersion: number
  /**
   * Preenchido quando o projeto foi alterado por outra origem (outra aba, sincronização) depois de
   * aberto: a versão que estava sendo editada foi salva como cópia, sem perder nenhuma das duas.
   */
  conflictCopy?: Project
}

export interface SaveOptions {
  /** Cópia inicial ainda não editada (não é enviada à nuvem até ser alterada). */
  pristine?: boolean
  /** Versão local em que a edição se baseia; diferente da atual = conflito (salva como cópia). */
  expectVersion?: number | null
}

function newMeta(id: string): SyncMeta {
  return { id, revision: null, legacyBase: null, dirty: 1, localVersion: 0, deleted: 0, pendingOp: null }
}

/**
 * Grava o projeto localmente e o marca como alterado para a sincronização.
 * Operação atômica (projeto + controle de sincronização na mesma transação).
 */
export async function saveProject(p: Project, opts?: SaveOptions): Promise<SaveResult> {
  const target = db
  let out: SaveResult
  try {
    out = await target.transaction('rw', target.projects, target.syncMeta, target.images, async () => {
      const prev = await target.syncMeta.get(p.id)
      const exists = !!(await target.projects.get(p.id))
      if (opts?.expectVersion != null && exists && prev && prev.localVersion !== opts.expectVersion) {
        // Alterado por outra origem desde que foi aberto: salva a versão em edição como cópia.
        const copyId = uid('proj')
        const images = []
        for (const img of p.referenceImages) {
          const nid = uid('img')
          const row = await target.images.get(img.id)
          if (row) await target.images.put({ id: nid, projectId: copyId, blob: row.blob })
          images.push({ ...img, id: nid })
        }
        const copy: Project = { ...p, id: copyId, name: p.name.endsWith(CONFLICT_SUFFIX) ? p.name : p.name + CONFLICT_SUFFIX, referenceImages: images }
        await target.projects.put({ id: copy.id, name: copy.name, updatedAt: copy.updatedAt, data: copy })
        await target.syncMeta.put({ ...newMeta(copy.id), localVersion: 1 })
        return { localVersion: 1, conflictCopy: copy }
      }
      await target.projects.put({ id: p.id, name: p.name, updatedAt: p.updatedAt, data: p })
      if (opts?.pristine) {
        const meta: SyncMeta = { ...(prev ?? newMeta(p.id)), dirty: 0, deleted: 0 }
        await target.syncMeta.put(meta)
        return { localVersion: meta.localVersion }
      }
      const base = prev ?? newMeta(p.id)
      const meta: SyncMeta = { ...base, dirty: 1, deleted: 0, localVersion: base.localVersion + 1 }
      await target.syncMeta.put(meta)
      return { localVersion: meta.localVersion }
    })
  } catch (e) {
    throw new StorageWriteError(e)
  }
  if (!opts?.pristine) localChangeListener?.()
  return out
}

export async function getLocalVersion(id: string): Promise<number | null> {
  return (await db.syncMeta.get(id))?.localVersion ?? null
}

export async function loadProject(id: string): Promise<Project | null> {
  const row = await db.projects.get(id)
  if (!row) return null
  return migrateAndValidate(row.data)
}

export async function listProjects(target: CasaDB = db): Promise<{ id: string; name: string; updatedAt: string; layoutLabel: string; parentProjectId: string | null; itemCount: number }[]> {
  const rows = await target.projects.orderBy('updatedAt').reverse().toArray()
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    updatedAt: r.updatedAt,
    layoutLabel: r.data.layout?.label ?? 'Original',
    parentProjectId: r.data.layout?.parentProjectId ?? null,
    itemCount: r.data.items?.length ?? 0,
  }))
}

export async function deleteProject(id: string): Promise<void> {
  const target = db
  await target.transaction('rw', target.projects, target.images, target.syncMeta, target.syncImagePending, async () => {
    const row = await target.projects.get(id)
    await target.projects.delete(id)
    await target.images.where('projectId').equals(id).delete()
    await target.syncImagePending.where('projectId').equals(id).delete()
    const prev = await target.syncMeta.get(id)
    if (!prev || (prev.revision === null && !prev.legacyBase)) {
      // Nunca esteve na nuvem: nada a propagar.
      await target.syncMeta.delete(id)
    } else {
      await target.syncMeta.put({
        ...prev,
        dirty: 1,
        deleted: 1,
        localVersion: prev.localVersion + 1,
        pendingOp: null,
        imageIds: row?.data.referenceImages.map((i) => i.id) ?? [],
      })
    }
  })
  localChangeListener?.()
}

export async function putImage(id: string, projectId: string, blob: Blob) {
  try {
    await db.images.put({ id, projectId, blob })
  } catch (e) {
    throw new StorageWriteError(e)
  }
}

export async function getImage(id: string): Promise<Blob | null> {
  return (await db.images.get(id))?.blob ?? null
}

export async function deleteImage(id: string) {
  await db.images.delete(id)
}

/** Copia as imagens de um projeto para outro (duplicação/alternativas), com novos IDs. */
export async function copyImages(mapping: { from: string; to: string }[], projectId: string) {
  for (const m of mapping) {
    const blob = await getImage(m.from)
    if (blob) await putImage(m.to, projectId, blob)
  }
}

export async function getPref<T>(key: string, fallback: T): Promise<T> {
  const r = await db.prefs.get(key)
  return (r?.value as T) ?? fallback
}

export async function setPref(key: string, value: unknown) {
  await db.prefs.put({ key, value })
}

/** Quantidade de alterações ainda não confirmadas pela nuvem (projetos + exclusões + fotografias). */
export async function pendingSyncCount(target: CasaDB = db): Promise<number> {
  const dirty = await target.syncMeta.where('dirty').equals(1).count()
  const images = await target.syncImagePending.count()
  return dirty + images
}

/* ------------------------------------------------------------------------------------------ */
/* Adaptador do banco IndexedDB para o motor de sincronização compartilhado (src/sync/core.ts) */
/* ------------------------------------------------------------------------------------------ */

export class DexieSyncStore implements LocalSyncStore {
  private readonly d: CasaDB
  constructor(d: CasaDB) {
    this.d = d
  }

  async listProjectIds() {
    return (await this.d.projects.toCollection().primaryKeys()) as string[]
  }
  async loadProject(id: string) {
    const row = await this.d.projects.get(id)
    return row ? migrateAndValidate(row.data) : null
  }
  listMetas() {
    return this.d.syncMeta.toArray()
  }
  getMeta(id: string) {
    return this.d.syncMeta.get(id)
  }
  async applyRemote(p: Project, revision: number, expected: number | null) {
    const d = this.d
    return d.transaction('rw', d.projects, d.syncMeta, async () => {
      const meta = await d.syncMeta.get(p.id)
      const exists = !!(await d.projects.get(p.id))
      const current = exists ? (meta?.localVersion ?? 0) : null
      if (expected === null ? exists : current !== expected) return false
      if (meta?.deleted) return false
      await d.projects.put({ id: p.id, name: p.name, updatedAt: p.updatedAt, data: p })
      const localVersion = (meta?.localVersion ?? 0) + 1
      await d.syncMeta.put({ id: p.id, revision, legacyBase: null, dirty: 0, localVersion, deleted: 0, pendingOp: null })
      return true
    })
  }
  async ackPush(id: string, revision: number, pushedLocalVersion: number) {
    const d = this.d
    await d.transaction('rw', d.syncMeta, async () => {
      const m = await d.syncMeta.get(id)
      if (!m) return
      const unchanged = m.localVersion === pushedLocalVersion
      await d.syncMeta.put({ ...m, revision, legacyBase: null, dirty: unchanged ? 0 : 1, pendingOp: unchanged ? null : m.pendingOp })
    })
  }
  async setPendingOp(id: string, op: SyncMeta['pendingOp']) {
    await this.d.syncMeta.update(id, { pendingOp: op })
  }
  async setRevision(id: string, revision: number | null) {
    await this.d.syncMeta.update(id, { revision, legacyBase: null })
  }
  async removeLocal(id: string, expected: number | null) {
    const d = this.d
    return d.transaction('rw', d.projects, d.images, d.syncMeta, d.syncImagePending, async () => {
      const meta = await d.syncMeta.get(id)
      if (expected !== null && meta && meta.localVersion !== expected) return false
      await d.projects.delete(id)
      await d.images.where('projectId').equals(id).delete()
      await d.syncImagePending.where('projectId').equals(id).delete()
      await d.syncMeta.delete(id)
      return true
    })
  }
  async forgetDeleted(id: string) {
    await this.d.syncMeta.delete(id)
  }
  async saveNewProject(p: Project) {
    const d = this.d
    return d.transaction('rw', d.projects, d.syncMeta, async () => {
      if ((await d.projects.get(p.id)) || (await d.syncMeta.get(p.id))) return false
      await d.projects.put({ id: p.id, name: p.name, updatedAt: p.updatedAt, data: p })
      await d.syncMeta.put({ ...newMeta(p.id), localVersion: 1 })
      return true
    })
  }
  async getImage(id: string) {
    return (await this.d.images.get(id))?.blob ?? null
  }
  async putImage(id: string, projectId: string, blob: Blob) {
    await this.d.images.put({ id, projectId, blob })
  }
  async isImageSynced(id: string) {
    return !!(await this.d.syncImages.get(id))
  }
  async markImageSynced(id: string) {
    await this.d.syncImages.put({ id })
  }
  async setImagePending(id: string, projectId: string, pending: boolean) {
    if (pending) await this.d.syncImagePending.put({ id, projectId })
    else await this.d.syncImagePending.delete(id)
  }
  listPendingImages() {
    return this.d.syncImagePending.toArray()
  }
}

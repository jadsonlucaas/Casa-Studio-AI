import Dexie, { type Table } from 'dexie'
import type { Project } from '../domain/schema'
import { migrateAndValidate } from '../domain/migrations'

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

/**
 * Controle de sincronização com a nuvem, por projeto.
 * - base: `updated_at` do servidor na última sincronização (null = nunca sincronizado);
 * - dirty: 1 quando há alteração local ainda não enviada;
 * - localSavedAt: horário da última gravação local (desempate em conflitos);
 * - deleted: 1 quando o projeto foi excluído neste aparelho (exclusão a propagar).
 */
export interface SyncMetaRow {
  id: string
  base: string | null
  dirty: 0 | 1
  localSavedAt: string
  deleted: 0 | 1
}

export interface PrefRow {
  key: string
  value: unknown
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

  constructor(name = 'casa-studio-ai') {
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
  }
}

export let db = new CasaDB()

/** Avisado após cada alteração local (não vinda da nuvem); usado para agendar a sincronização. */
let localChangeListener: (() => void) | null = null
export function setLocalChangeListener(fn: (() => void) | null) {
  localChangeListener = fn
}

/** Usado pelos testes para isolar o banco. */
export function setDatabase(next: CasaDB) {
  db = next
}

/**
 * Grava o projeto localmente. Por padrão marca o projeto como alterado para a sincronização;
 * `fromSync: true` é usado quando a gravação vem da própria nuvem (não reenviar).
 */
export async function saveProject(p: Project, opts?: { fromSync?: boolean; base?: string }): Promise<void> {
  await db.transaction('rw', db.projects, db.syncMeta, async () => {
    await db.projects.put({ id: p.id, name: p.name, updatedAt: p.updatedAt, data: p })
    const prev = await db.syncMeta.get(p.id)
    if (opts?.fromSync) {
      await db.syncMeta.put({ id: p.id, base: opts.base ?? prev?.base ?? null, dirty: 0, localSavedAt: prev?.localSavedAt ?? p.updatedAt, deleted: 0 })
    } else {
      await db.syncMeta.put({ id: p.id, base: prev?.base ?? null, dirty: 1, localSavedAt: new Date().toISOString(), deleted: 0 })
    }
  })
  if (!opts?.fromSync) localChangeListener?.()
}

export async function loadProject(id: string): Promise<Project | null> {
  const row = await db.projects.get(id)
  if (!row) return null
  return migrateAndValidate(row.data)
}

export async function listProjects(): Promise<{ id: string; name: string; updatedAt: string; layoutLabel: string; parentProjectId: string | null; itemCount: number }[]> {
  const rows = await db.projects.orderBy('updatedAt').reverse().toArray()
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    updatedAt: r.updatedAt,
    layoutLabel: r.data.layout?.label ?? 'Original',
    parentProjectId: r.data.layout?.parentProjectId ?? null,
    itemCount: r.data.items?.length ?? 0,
  }))
}

export async function deleteProject(id: string, opts?: { fromSync?: boolean }): Promise<void> {
  await db.transaction('rw', db.projects, db.images, db.syncMeta, async () => {
    await db.projects.delete(id)
    await db.images.where('projectId').equals(id).delete()
    const prev = await db.syncMeta.get(id)
    if (opts?.fromSync || !prev?.base) {
      // Nunca esteve na nuvem (ou a exclusão veio dela): nada a propagar.
      await db.syncMeta.delete(id)
    } else {
      await db.syncMeta.put({ ...prev, dirty: 1, deleted: 1, localSavedAt: new Date().toISOString() })
    }
  })
  if (!opts?.fromSync) localChangeListener?.()
}

export async function putImage(id: string, projectId: string, blob: Blob) {
  await db.images.put({ id, projectId, blob })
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

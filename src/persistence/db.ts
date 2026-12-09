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

export interface PrefRow {
  key: string
  value: unknown
}

/** Banco local (IndexedDB). Nada é enviado a servidores externos. */
export class CasaDB extends Dexie {
  projects!: Table<ProjectRow, string>
  images!: Table<ImageRow, string>
  prefs!: Table<PrefRow, string>

  constructor(name = 'casa-studio-ai') {
    super(name)
    this.version(1).stores({
      projects: 'id, name, updatedAt',
      images: 'id, projectId',
      prefs: 'key',
    })
  }
}

export let db = new CasaDB()

/** Usado pelos testes para isolar o banco. */
export function setDatabase(next: CasaDB) {
  db = next
}

export async function saveProject(p: Project): Promise<void> {
  await db.projects.put({ id: p.id, name: p.name, updatedAt: p.updatedAt, data: p })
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

export async function deleteProject(id: string): Promise<void> {
  await db.transaction('rw', db.projects, db.images, async () => {
    await db.projects.delete(id)
    await db.images.where('projectId').equals(id).delete()
  })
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

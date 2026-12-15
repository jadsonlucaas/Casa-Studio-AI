import { migrateAndValidate } from '@shared/domain/migrations'
import type { Project } from '@shared/domain/schema'
import type { ImageStore, ProjectRepository, ProjectSummary } from '@/services/persistence/types'

/** Repositório em memória com a mesma semântica do SQLite (JSON serializado + validação ao carregar). */
export class MemoryRepository implements ProjectRepository {
  rows = new Map<string, string>()
  meta = new Map<string, string>()
  async init() {}
  async save(p: Project) {
    this.rows.set(p.id, JSON.stringify(p))
  }
  async load(id: string) {
    const r = this.rows.get(id)
    return r ? migrateAndValidate(JSON.parse(r)) : null
  }
  async list(): Promise<ProjectSummary[]> {
    return [...this.rows.values()]
      .map((r) => JSON.parse(r) as Project)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((p) => ({
        id: p.id,
        name: p.name,
        updatedAt: p.updatedAt,
        layoutLabel: p.layout.label,
        parentProjectId: p.layout.parentProjectId,
        itemCount: p.items.length,
      }))
  }
  async count() {
    return this.rows.size
  }
  async remove(id: string) {
    this.rows.delete(id)
  }
  async getMeta<T>(key: string, fallback: T): Promise<T> {
    const v = this.meta.get(key)
    return v === undefined ? fallback : (JSON.parse(v) as T)
  }
  async setMeta(key: string, value: unknown) {
    this.meta.set(key, JSON.stringify(value ?? null))
  }
}

export class MemoryImageStore implements ImageStore {
  files = new Map<string, { projectId: string; base64: string; mime: string }>()
  async importFromUri(id: string, projectId: string, sourceUri: string, mime: string) {
    const base64 = Buffer.from(`conteudo:${sourceUri}`).toString('base64')
    this.files.set(id, { projectId, base64, mime })
    return { size: base64.length }
  }
  async writeBase64(id: string, projectId: string, base64: string, mime: string) {
    this.files.set(id, { projectId, base64, mime })
  }
  async readBase64(id: string) {
    const f = this.files.get(id)
    return f ? { base64: f.base64, mime: f.mime } : null
  }
  async uriOf(id: string) {
    return this.files.has(id) ? `file:///mem/${id}` : null
  }
  async copy(fromId: string, toId: string, projectId: string) {
    const f = this.files.get(fromId)
    if (f) this.files.set(toId, { ...f, projectId })
  }
  async remove(id: string) {
    this.files.delete(id)
  }
  async removeProject(projectId: string) {
    for (const [k, v] of this.files) if (v.projectId === projectId) this.files.delete(k)
  }
}

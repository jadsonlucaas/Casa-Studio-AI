import { migrateAndValidate } from '@shared/domain/migrations'
import type { Project } from '@shared/domain/schema'
import type { ImageStore, ProjectRepository, ProjectSummary, SaveOptions, SaveResult } from '@/services/persistence/types'

/**
 * Repositório em memória com a mesma semântica do SQLite (JSON serializado + validação ao carregar,
 * versão local e cópia em conflito). A sincronização é testada com SQLite real em tests/integration (raiz).
 */
export class MemoryRepository implements ProjectRepository {
  rows = new Map<string, string>()
  meta = new Map<string, string>()
  versions = new Map<string, number>()
  dirty = new Set<string>()
  private n = 0
  async init() {}
  async save(p: Project, opts?: SaveOptions): Promise<SaveResult> {
    const cur = this.versions.get(p.id)
    if (opts?.expectVersion != null && this.rows.has(p.id) && cur !== undefined && cur !== opts.expectVersion) {
      const copy: Project = { ...p, id: `proj_copia_${++this.n}`, name: `${p.name} (cópia de conflito)` }
      this.rows.set(copy.id, JSON.stringify(copy))
      this.versions.set(copy.id, 1)
      this.dirty.add(copy.id)
      return { localVersion: 1, conflictCopy: copy }
    }
    this.rows.set(p.id, JSON.stringify(p))
    const v = (cur ?? 0) + (opts?.pristine ? 0 : 1)
    this.versions.set(p.id, v)
    if (!opts?.pristine) this.dirty.add(p.id)
    return { localVersion: v }
  }
  async localVersion(id: string) {
    return this.versions.get(id) ?? null
  }
  async pendingCount() {
    return this.dirty.size
  }
  syncStore(): never {
    throw new Error('Sincronização não disponível no repositório em memória.')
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
    this.versions.delete(id)
    this.dirty.delete(id)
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

import { FileImageStore } from './fileImageStore'
import { SQLiteProjectRepository } from './sqliteRepository'
import type { ImageStore, ProjectRepository } from './types'

export type { ImageStore, ProjectRepository, ProjectSummary } from './types'

/**
 * Ponto único de acesso ao armazenamento. Os testes substituem as implementações
 * com `setStorage` (em memória), sem alterar o restante do código.
 */
let repo: ProjectRepository | null = null
let images: ImageStore | null = null

export function getRepository(): ProjectRepository {
  if (!repo) repo = new SQLiteProjectRepository()
  return repo
}

export function getImageStore(): ImageStore {
  if (!images) images = new FileImageStore()
  return images
}

export function setStorage(next: { repository?: ProjectRepository; images?: ImageStore }) {
  if (next.repository) repo = next.repository
  if (next.images) images = next.images
}

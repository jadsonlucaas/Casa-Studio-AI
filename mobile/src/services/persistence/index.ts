import { Directory, Paths } from 'expo-file-system'
import { FileImageStore } from './fileImageStore'
import { LOCAL_DB_NAME, SQLiteProjectRepository } from './sqliteRepository'
import type { ImageStore, ProjectRepository } from './types'

export { setLocalChangeListener } from './changes'
export type { ImageStore, NativeImage, ProjectRepository, ProjectSummary, SaveOptions, SaveResult } from './types'

/**
 * Espaços de armazenamento isolados (mesma regra da web):
 * - `local`: projetos criados sem conta (banco e pasta de fotos históricos, preservados);
 * - `user:<id>`: projetos de uma conta, em banco e pasta de fotografias próprios.
 */
export type SpaceId = 'local' | `user:${string}`

export function spaceDbName(space: SpaceId) {
  return space === 'local' ? LOCAL_DB_NAME : `casa-studio-ai-${space.replace(/[^a-z0-9-]/gi, '_')}.db`
}
function spaceImagesDir(space: SpaceId) {
  return space === 'local' ? 'images' : `images-${space.replace(/[^a-z0-9-]/gi, '_')}`
}

/**
 * Ponto único de acesso ao armazenamento. Os testes substituem as implementações
 * com `setStorage` (em memória), sem alterar o restante do código.
 */
let repo: ProjectRepository | null = null
let images: ImageStore | null = null
let current: SpaceId = 'local'

export function activeSpace(): SpaceId {
  return current
}

export function getImageStore(): ImageStore {
  if (!images) images = new FileImageStore(new Directory(Paths.document, spaceImagesDir(current)))
  return images
}

export function getRepository(): ProjectRepository {
  if (!repo) repo = new SQLiteProjectRepository(spaceDbName(current), () => getImageStore())
  return repo
}

/** Troca o espaço ativo (fecha o banco anterior). Nada de um espaço passa para outro. */
export async function openSpaceStorage(space: SpaceId) {
  if (space === current && repo) return
  const prev = repo
  current = space
  repo = null
  images = null
  await prev?.close?.()
}

/** Abre o armazenamento de outro espaço sem torná-lo ativo (ex.: importação explícita). */
export function storageFor(space: SpaceId): { repository: ProjectRepository; images: ImageStore } {
  const imgs = new FileImageStore(new Directory(Paths.document, spaceImagesDir(space)))
  return { repository: new SQLiteProjectRepository(spaceDbName(space), () => imgs), images: imgs }
}

export function setStorage(next: { repository?: ProjectRepository; images?: ImageStore; space?: SpaceId }) {
  if (next.repository) repo = next.repository
  if (next.images) images = next.images
  if (next.space) current = next.space
}

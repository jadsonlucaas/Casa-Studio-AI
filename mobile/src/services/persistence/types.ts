import type { Project } from '@shared/domain/schema'

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: string
  layoutLabel: string
  parentProjectId: string | null
  itemCount: number
}

/** Armazenamento de projetos (SQLite no aparelho; implementação em memória nos testes). */
export interface ProjectRepository {
  init(): Promise<void>
  save(p: Project): Promise<void>
  load(id: string): Promise<Project | null>
  list(): Promise<ProjectSummary[]>
  count(): Promise<number>
  remove(id: string): Promise<void>
  getMeta<T>(key: string, fallback: T): Promise<T>
  setMeta(key: string, value: unknown): Promise<void>
}

/** Armazenamento das fotografias de referência (arquivos no diretório do aplicativo). */
export interface ImageStore {
  /** Copia um arquivo (câmera/galeria) para o armazenamento do app. */
  importFromUri(id: string, projectId: string, sourceUri: string, mime: string): Promise<{ size: number }>
  /** Grava uma imagem recebida em base64 (importação de projeto). */
  writeBase64(id: string, projectId: string, base64: string, mime: string): Promise<void>
  readBase64(id: string): Promise<{ base64: string; mime: string } | null>
  /** URI local para exibição (expo-image). */
  uriOf(id: string): Promise<string | null>
  copy(fromId: string, toId: string, projectId: string): Promise<void>
  remove(id: string): Promise<void>
  removeProject(projectId: string): Promise<void>
}

import type { Project } from '@shared/domain/schema'
import type { LocalSyncStore } from '@shared/sync/core'

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: string
  layoutLabel: string
  parentProjectId: string | null
  itemCount: number
}

/** Fotografia em base64, como o app guarda e envia (mesmo protocolo da web). */
export interface NativeImage {
  size: number
  type: string
  base64: string
}

export interface SaveOptions {
  /** Cópia inicial ainda não editada (não é enviada à nuvem até ser alterada). */
  pristine?: boolean
  /** Versão local em que a edição se baseia; diferente da atual = salva como cópia (nada é sobrescrito). */
  expectVersion?: number | null
}

export interface SaveResult {
  localVersion: number
  conflictCopy?: Project
}

/** Armazenamento de projetos (SQLite no aparelho; implementação em memória nos testes). */
export interface ProjectRepository {
  init(): Promise<void>
  save(p: Project, opts?: SaveOptions): Promise<SaveResult>
  load(id: string): Promise<Project | null>
  list(): Promise<ProjectSummary[]>
  count(): Promise<number>
  /** Exclui; se o projeto já esteve na nuvem, registra a exclusão para propagar. */
  remove(id: string): Promise<void>
  getMeta<T>(key: string, fallback: T): Promise<T>
  setMeta(key: string, value: unknown): Promise<void>
  /** Versão local do projeto (detecta alterações vindas de outra origem). */
  localVersion(id: string): Promise<number | null>
  /** Alterações ainda não confirmadas pela nuvem. */
  pendingCount(): Promise<number>
  /** Adaptador para o motor de sincronização compartilhado. */
  syncStore(images: ImageStore): LocalSyncStore<NativeImage>
  close?(): Promise<void>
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

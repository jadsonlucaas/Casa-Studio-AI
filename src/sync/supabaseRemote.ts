/**
 * Nuvem Supabase para o motor de sincronização — COMPARTILHADA entre web e app nativo.
 * Não lê configuração nem cria o cliente: cada plataforma cria o seu (web: ./remote.ts; app: mobile/src/services/sync).
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Project } from '../domain/schema'
import { UnreadableImageError, type ImagePayload, type RemoteRow, type SyncRemote, type WriteResult } from './core'

export const IMAGES_BUCKET = 'project-images'

/** Conversão do formato de imagem da plataforma para o envio/recebimento do Storage. */
export interface ImageCodec<I extends ImagePayload> {
  toUpload(img: I): Blob | ArrayBuffer | Promise<Blob | ArrayBuffer>
  fromDownload(data: Blob): Promise<I>
}

/**
 * Web: envia os bytes (ArrayBuffer), e não o Blob. Com Blob o cliente do Supabase monta um FormData, e no
 * Safari do iPhone um Blob lido do IndexedDB chega vazio ao servidor ("No content provided").
 */
export const blobCodec: ImageCodec<Blob> = {
  toUpload: async (b) => {
    try {
      return await b.arrayBuffer()
    } catch {
      throw new UnreadableImageError()
    }
  },
  fromDownload: async (b) => b,
}

function byteLength(body: Blob | ArrayBuffer) {
  return 'byteLength' in body ? body.byteLength : body.size
}

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`${what}: ${error?.message ?? 'erro desconhecido'}`)
}

type RpcRow = { status: WriteResult['status']; revision: number | string | null; last_op_id: string | null }
function toWrite(data: unknown): WriteResult {
  const row = (Array.isArray(data) ? data[0] : data) as RpcRow | undefined
  if (!row) throw new Error('Resposta vazia da nuvem.')
  return { status: row.status, revision: row.revision == null ? null : Number(row.revision), lastOpId: row.last_op_id }
}

/**
 * Nuvem do usuário conectado. O servidor identifica o usuário pelo token (auth.uid()), e não por um
 * parâmetro enviado pelo aparelho; `userId` só monta o caminho das fotografias (também protegido por RLS).
 */
export function createSupabaseRemote<I extends ImagePayload = Blob>(client: SupabaseClient, userId: string, codec: ImageCodec<I> = blobCodec as unknown as ImageCodec<I>): SyncRemote<I> {
  const path = (imageId: string) => `${userId}/${imageId}`
  return {
    async list(): Promise<RemoteRow[]> {
      const { data, error } = await client.from('projects').select('id, revision, deleted, updated_at, last_op_id').eq('user_id', userId)
      if (error) fail('Falha ao listar projetos na nuvem', error)
      return (data ?? []).map((r) => ({ id: r.id as string, revision: Number(r.revision), deleted: !!r.deleted, updatedAt: r.updated_at as string, lastOpId: (r.last_op_id as string | null) ?? null }))
    },
    async get(id) {
      const { data, error } = await client.from('projects').select('data, revision, deleted').eq('user_id', userId).eq('id', id).maybeSingle()
      if (error) fail('Falha ao baixar projeto', error)
      return data ? { data: data.data, revision: Number(data.revision), deleted: !!data.deleted } : null
    },
    async push(p: Project, baseRevision, opId) {
      const { data, error } = await client.rpc('casa_push_project', { p_id: p.id, p_base_revision: baseRevision, p_name: p.name, p_data: p, p_op_id: opId })
      if (error) fail('Falha ao enviar projeto', error)
      return toWrite(data)
    },
    async remove(id, baseRevision, opId) {
      const { data, error } = await client.rpc('casa_delete_project', { p_id: id, p_base_revision: baseRevision, p_op_id: opId })
      if (error) fail('Falha ao excluir projeto na nuvem', error)
      return toWrite(data)
    },
    async uploadImage(id, img, mime) {
      const body = await codec.toUpload(img)
      if (byteLength(body) === 0) throw new UnreadableImageError()
      const { error } = await client.storage.from(IMAGES_BUCKET).upload(path(id), body, { upsert: true, contentType: mime })
      if (error) fail('Falha ao enviar fotografia', error)
    },
    async downloadImage(id) {
      const { data, error } = await client.storage.from(IMAGES_BUCKET).download(path(id))
      if (error) {
        const e = error as { status?: number; statusCode?: string | number; message?: string }
        const status = Number(e.status ?? e.statusCode)
        if (status === 400 || status === 404 || /not found/i.test(e.message ?? '')) return null
        fail('Falha ao baixar fotografia', error)
      }
      return data ? codec.fromDownload(data) : null
    },
    async deleteImages(ids) {
      if (!ids.length) return
      await client.storage.from(IMAGES_BUCKET).remove(ids.map(path))
    },
  }
}

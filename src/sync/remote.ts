/** Implementação da nuvem com Supabase (banco Postgres + Storage), carregada sob demanda. */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Project } from '../domain/schema'
import { IMAGES_BUCKET, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config'
import type { RemoteRow, SyncRemote, WriteResult } from './core'

let clientPromise: Promise<SupabaseClient> | null = null

export function getClient(): Promise<SupabaseClient> {
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'casa-studio-ai-auth' },
    }),
  )
  return clientPromise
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
export function createSupabaseRemote(client: SupabaseClient, userId: string): SyncRemote {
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
    async uploadImage(id, blob, mime) {
      const { error } = await client.storage.from(IMAGES_BUCKET).upload(path(id), blob, { upsert: true, contentType: mime })
      if (error) fail('Falha ao enviar fotografia', error)
    },
    async downloadImage(id) {
      const { data, error } = await client.storage.from(IMAGES_BUCKET).download(path(id))
      if (error) {
        const status = (error as { status?: number; statusCode?: string }).status ?? Number((error as { statusCode?: string }).statusCode)
        if (status === 400 || status === 404) return null
        fail('Falha ao baixar fotografia', error)
      }
      return data
    },
    async deleteImages(ids) {
      if (!ids.length) return
      await client.storage.from(IMAGES_BUCKET).remove(ids.map(path))
    },
  }
}

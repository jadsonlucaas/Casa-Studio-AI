/** Implementação da nuvem com Supabase (banco Postgres + Storage), carregada sob demanda. */
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Project } from '../domain/schema'
import { IMAGES_BUCKET, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config'
import type { RemoteRow, SyncRemote } from './engine'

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

export function createSupabaseRemote(client: SupabaseClient, userId: string): SyncRemote {
  const path = (imageId: string) => `${userId}/${imageId}`
  return {
    async list(): Promise<RemoteRow[]> {
      const { data, error } = await client.from('projects').select('id, updated_at, deleted')
      if (error) fail('Falha ao listar projetos na nuvem', error)
      return (data ?? []).map((r) => ({ id: r.id as string, updatedAt: r.updated_at as string, deleted: !!r.deleted }))
    },
    async get(id) {
      const { data, error } = await client.from('projects').select('data, updated_at').eq('id', id).maybeSingle()
      if (error) fail('Falha ao baixar projeto', error)
      return data ? { data: data.data, updatedAt: data.updated_at as string } : null
    },
    async put(p: Project) {
      const { data, error } = await client
        .from('projects')
        .upsert({ user_id: userId, id: p.id, name: p.name, data: p, deleted: false }, { onConflict: 'user_id,id' })
        .select('updated_at')
        .single()
      if (error) fail('Falha ao enviar projeto', error)
      return data.updated_at as string
    },
    async markDeleted(id) {
      const { data, error } = await client.from('projects').update({ deleted: true, data: null }).eq('id', id).select('updated_at').maybeSingle()
      if (error) fail('Falha ao excluir projeto na nuvem', error)
      return (data?.updated_at as string) ?? new Date().toISOString()
    },
    async uploadImage(id, blob) {
      const { error } = await client.storage.from(IMAGES_BUCKET).upload(path(id), blob, { upsert: true, contentType: blob.type || 'application/octet-stream' })
      if (error) fail('Falha ao enviar fotografia', error)
    },
    async downloadImage(id) {
      const { data, error } = await client.storage.from(IMAGES_BUCKET).download(path(id))
      if (error) return null
      return data
    },
  }
}

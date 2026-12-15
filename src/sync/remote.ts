/** Cliente Supabase da WEB (carregado sob demanda). A nuvem em si é compartilhada: ./supabaseRemote.ts. */
import type { SupabaseClient } from '@supabase/supabase-js'
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from './config'

export { createSupabaseRemote } from './supabaseRemote'

let clientPromise: Promise<SupabaseClient> | null = null

export function getClient(): Promise<SupabaseClient> {
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'casa-studio-ai-auth' },
    }),
  )
  return clientPromise
}

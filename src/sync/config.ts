/**
 * Configuração da nuvem (Supabase). A chave publicável é feita para ficar no navegador:
 * o acesso aos dados é protegido por login e por regras de segurança por usuário (RLS).
 * Pode ser substituída por variáveis de ambiente VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY.
 * Com `VITE_SYNC_DISABLED=1` a sincronização fica desligada (app 100% local).
 */
const env = import.meta.env as Record<string, string | undefined>

export const SUPABASE_URL = env.VITE_SUPABASE_URL ?? 'https://ialfasjhgkuyvzgrsxku.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_Z19mkJNbGRVsJQwulbAVRg_D3i175H5'
export const SYNC_ENABLED = env.VITE_SYNC_DISABLED !== '1' && !!SUPABASE_URL && !!SUPABASE_PUBLISHABLE_KEY

export { IMAGES_BUCKET } from './supabaseRemote'

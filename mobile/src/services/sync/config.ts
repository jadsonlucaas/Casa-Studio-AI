/**
 * Configuração da nuvem no app (mesmo projeto Supabase da web).
 * A chave publicável é feita para ficar no aplicativo: o acesso aos dados é protegido por login e RLS.
 * Pode ser substituída por EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 * com EXPO_PUBLIC_SYNC_DISABLED=1 o app fica 100% local.
 */
export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://ialfasjhgkuyvzgrsxku.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? 'sb_publishable_Z19mkJNbGRVsJQwulbAVRg_D3i175H5'
export const SYNC_ENABLED = process.env.EXPO_PUBLIC_SYNC_DISABLED !== '1' && !!SUPABASE_URL && !!SUPABASE_PUBLISHABLE_KEY
export const AUTH_STORAGE_KEY = 'casa-studio-ai-auth'

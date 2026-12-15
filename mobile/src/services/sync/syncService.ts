/**
 * Sincronização do app nativo com a nuvem — MESMAS regras da web (motor compartilhado em
 * src/sync/core.ts): revisão controlada pelo servidor, gravação condicional, opId idempotente,
 * conflitos preservados como cópia, lápides de exclusão e isolamento por conta.
 *
 * Cada identidade tem seu próprio banco SQLite e sua pasta de fotografias. Ao entrar, sair ou trocar
 * de conta, a sincronização em andamento é cancelada antes de trocar o banco ativo.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { AppState } from 'react-native'
import { create } from 'zustand'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { SyncCancelledError, syncOnce, type SyncConflict, type SyncResult } from '@shared/sync/core'
import { createSupabaseRemote } from '@shared/sync/supabaseRemote'
import { cloneProject } from '@shared/domain/operations'
import { uid } from '@shared/domain/factory'
import { activeSpace, getImageStore, getRepository, openSpaceStorage, setLocalChangeListener, storageFor, type SpaceId } from '@/services/persistence'
import { useProjectStore } from '@/stores/projectStore'
import { AUTH_STORAGE_KEY, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, SYNC_ENABLED } from './config'
import { nativeImageCodec } from './codec'

export type SyncStatus = 'desconectado' | 'pendente' | 'sincronizando' | 'sincronizado' | 'offline' | 'erro' | 'conflito'

interface SyncState {
  enabled: boolean
  email: string | null
  status: SyncStatus
  lastSyncAt: string | null
  error: string | null
  pending: number
  pendingImages: number
  conflicts: SyncConflict[]
}

export const useSyncStore = create<SyncState>(() => ({
  enabled: SYNC_ENABLED,
  email: null,
  status: 'desconectado',
  lastSyncAt: null,
  error: null,
  pending: 0,
  pendingImages: 0,
  conflicts: [],
}))

export interface SyncHooks {
  /** Troca o banco ativo e recarrega a interface (projectService.bootstrap). */
  reload: () => Promise<void>
  openProject: (id: string) => Promise<void>
  toast: (msg: string, kind?: 'info' | 'sucesso' | 'erro') => void
}

let client: SupabaseClient | null = null
let user: User | null = null
let hooks: SyncHooks | null = null
let running: Promise<void> | null = null
let abort: { aborted: boolean } | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let again = false
let queue: Promise<void> = Promise.resolve()
let started = false

const isNetwork = (m: string) => /network request failed|failed to fetch|network|timeout/i.test(m)
function messageOf(e: unknown) {
  const m = e instanceof Error ? e.message : String(e)
  if (isNetwork(m)) return 'Sem conexão com a nuvem. As alterações ficam salvas no aparelho e serão enviadas depois.'
  if (/permission denied|42501/i.test(m)) return 'A nuvem recusou a gravação (permissão). Os dados continuam salvos neste aparelho.'
  if (/casa_push_project|PGRST202/i.test(m)) return 'A nuvem ainda não foi atualizada para esta versão do app. Os dados continuam salvos neste aparelho.'
  return m
}

const newOpId = () => {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto
  if (c?.randomUUID) return c.randomUUID()
  // expo-crypto como alternativa (sempre disponível no app).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('expo-crypto') as typeof import('expo-crypto')).randomUUID()
}

async function getClient(): Promise<SupabaseClient> {
  if (client) return client
  await import('react-native-url-polyfill/auto')
  const { createClient } = await import('@supabase/supabase-js')
  client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { storage: AsyncStorage, storageKey: AUTH_STORAGE_KEY, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  })
  return client
}

/** Espaço da identidade guardada no aparelho (lido sem rede, antes de abrir o banco). */
export async function storedSpace(): Promise<SpaceId> {
  if (!SYNC_ENABLED) return 'local'
  try {
    const raw = await AsyncStorage.getItem(AUTH_STORAGE_KEY)
    const id = raw ? (JSON.parse(raw) as { user?: { id?: string } }).user?.id : null
    return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? `user:${id}` : 'local'
  } catch {
    return 'local'
  }
}

async function cancelRunning() {
  if (timer) clearTimeout(timer)
  timer = null
  again = false
  if (abort) abort.aborted = true
  if (running) await running.catch(() => undefined)
}

function setUser(next: User | null): Promise<void> {
  queue = queue.then(() => applyUser(next)).catch((e) => useSyncStore.setState({ error: messageOf(e) }))
  return queue
}

async function applyUser(next: User | null) {
  const target: SpaceId = next ? `user:${next.id}` : 'local'
  if ((user?.id ?? null) === (next?.id ?? null) && activeSpace() === target) {
    user = next
    useSyncStore.setState({ email: next?.email ?? null })
    return
  }
  await cancelRunning()
  user = next
  useSyncStore.setState({ email: next?.email ?? null, status: next ? 'pendente' : 'desconectado', error: null, pending: 0, pendingImages: 0, conflicts: [], lastSyncAt: null })
  if (activeSpace() !== target) {
    const st = useProjectStore.getState()
    if (st.project && st.saveState !== 'salvo') await st.saveNow()
    useProjectStore.getState().unload()
    await openSpaceStorage(target)
    await hooks?.reload()
  }
  if (next) requestSync(0)
}

/** Liga a sincronização (uma vez, depois que o banco local abriu). */
export async function startSync(h: SyncHooks) {
  hooks = h
  if (!SYNC_ENABLED || started) return
  started = true
  try {
    const c = await getClient()
    const { data } = await c.auth.getSession()
    c.auth.onAuthStateChange((_e, session) => {
      setTimeout(() => void setUser(session?.user ?? null), 0)
    })
    await setUser(data.session?.user ?? null)
  } catch (e) {
    useSyncStore.setState({ error: messageOf(e) })
  }
  setLocalChangeListener(notifyLocalChange)
  AppState.addEventListener('change', (s) => {
    if (s === 'active') requestSync(0)
  })
  const poll = () => {
    if (AppState.currentState === 'active') requestSync(0)
    setTimeout(poll, 30_000)
  }
  setTimeout(poll, 30_000)
}

export function requestSync(delay = 0) {
  if (!user || !client) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void runSync()
  }, delay)
}

/** Chamado após cada gravação local, para enviar em seguida. */
export function notifyLocalChange() {
  if (!user) return
  if (useSyncStore.getState().status !== 'sincronizando') useSyncStore.setState({ status: 'pendente' })
  requestSync(2500)
}

export async function runSync(): Promise<void> {
  if (!user || !client) return
  if (running) {
    again = true
    return running
  }
  const me = user
  if (activeSpace() !== `user:${me.id}`) return
  const repo = getRepository()
  const store = repo.syncStore(getImageStore())
  const signal = { aborted: false }
  abort = signal
  running = (async () => {
    useSyncStore.setState({ status: 'sincronizando', error: null })
    try {
      const ps = useProjectStore.getState()
      if (ps.project && ps.saveState !== 'salvo') await ps.saveNow()
      const result = await syncOnce(createSupabaseRemote(client!, me.id, nativeImageCodec), store, { newOpId, signal })
      if (signal.aborted || user?.id !== me.id) return
      await afterSync(result)
      const pending = await repo.pendingCount()
      const unsaved = useProjectStore.getState().saveState !== 'salvo'
      let status: SyncStatus = 'sincronizado'
      if (result.errors.length) status = result.errors.every((e) => isNetwork(e.message)) ? 'offline' : 'erro'
      else if (result.conflicts.length) status = 'conflito'
      else if (pending > 0 || unsaved) status = 'pendente'
      useSyncStore.setState({
        status,
        pending,
        pendingImages: result.pendingImages,
        conflicts: result.conflicts.length ? result.conflicts : useSyncStore.getState().conflicts,
        lastSyncAt: status === 'sincronizado' || status === 'conflito' ? new Date().toISOString() : useSyncStore.getState().lastSyncAt,
        error: result.errors.length ? messageOf(new Error(result.errors[0].message)) : null,
      })
      if (status === 'pendente') again = true
      if (status === 'erro' || status === 'offline') setTimeout(() => requestSync(0), 15_000)
    } catch (e) {
      if (e instanceof SyncCancelledError || signal.aborted) return
      useSyncStore.setState({ status: isNetwork(String(e)) ? 'offline' : 'erro', error: messageOf(e), pending: await repo.pendingCount().catch(() => 0) })
      setTimeout(() => requestSync(0), 15_000)
    }
  })()
  try {
    await running
  } finally {
    running = null
    if (abort === signal) abort = null
    if (again && !signal.aborted) {
      again = false
      requestSync(500)
    }
  }
}

async function afterSync(r: SyncResult) {
  if (r.conflicts.length) hooks?.toast(`${r.conflicts.length} projeto(s) alterados em dois aparelhos. Nenhuma versão foi descartada ("cópia de conflito").`, 'info')
  const st = useProjectStore.getState()
  const cur = st.project
  if (!cur) return
  const repo = getRepository()
  if (r.deletedLocal.includes(cur.id)) {
    const list = await repo.list()
    if (list[0]) await hooks?.openProject(list[0].id)
    hooks?.toast('O projeto aberto foi excluído em outro aparelho.', 'info')
    return
  }
  if (r.pulled.includes(cur.id)) {
    const fresh = await repo.load(cur.id)
    const version = await repo.localVersion(cur.id)
    const now = useProjectStore.getState()
    if (fresh && now.project === cur && now.saveState === 'salvo') {
      now.load(fresh, version)
      hooks?.toast('Projeto atualizado com alterações feitas em outro aparelho.', 'info')
    }
  }
}

function authError(msg: string) {
  if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.'
  if (/email not confirmed/i.test(msg)) return 'Confirme o e-mail pelo link enviado antes de entrar.'
  if (/already registered/i.test(msg)) return 'Este e-mail já tem conta. Use “Entrar”.'
  if (/password should be at least/i.test(msg)) return 'A senha precisa ter pelo menos 6 caracteres.'
  if (/rate limit/i.test(msg)) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'
  return messageOf(new Error(msg))
}

export async function signIn(email: string, password: string): Promise<string | null> {
  try {
    const c = await getClient()
    const { data, error } = await c.auth.signInWithPassword({ email: email.trim(), password })
    if (error) return authError(error.message)
    await setUser(data.user)
    return null
  } catch (e) {
    return messageOf(e)
  }
}

export async function signUp(email: string, password: string): Promise<{ error?: string; needsConfirmation?: boolean }> {
  try {
    const c = await getClient()
    const { data, error } = await c.auth.signUp({ email: email.trim(), password })
    if (error) return { error: authError(error.message) }
    if (!data.session) return { needsConfirmation: true }
    await setUser(data.user)
    return {}
  } catch (e) {
    return { error: messageOf(e) }
  }
}

export async function signOut() {
  try {
    await useProjectStore.getState().saveNow()
    if (user) await runSync()
    await cancelRunning()
    await client?.auth.signOut({ scope: 'local' })
  } finally {
    await AsyncStorage.removeItem(AUTH_STORAGE_KEY).catch(() => undefined)
    await setUser(null)
  }
}

/** Projetos do espaço sem conta (para importação explícita). */
export async function listLocalOnlyProjects() {
  if (activeSpace() === 'local') return []
  const { repository } = storageFor('local')
  try {
    return await repository.list()
  } finally {
    await repository.close?.()
  }
}

/** Importa CÓPIAS (novos IDs) de projetos sem conta para a conta ativa, após confirmação do usuário. */
export async function importLocalProjectsToAccount(ids: string[]) {
  if (activeSpace() === 'local') throw new Error('Entre em uma conta para importar.')
  const src = storageFor('local')
  const out: string[] = []
  try {
    for (const id of ids) {
      const p = await src.repository.load(id)
      if (!p) continue
      const copy = cloneProject(p, p.name)
      const mapping = copy.referenceImages.map((img) => ({ from: img.id, to: uid('img') }))
      copy.referenceImages = copy.referenceImages.map((img, i) => ({ ...img, id: mapping[i].to }))
      for (const m of mapping) {
        const data = await src.images.readBase64(m.from)
        if (data) await getImageStore().writeBase64(m.to, copy.id, data.base64, data.mime)
      }
      await getRepository().save(copy)
      out.push(copy.id)
    }
  } finally {
    await src.repository.close?.()
  }
  return out
}

export function syncLabel(status: SyncStatus, email: string | null, pending = 0) {
  if (!email) return 'Somente neste aparelho'
  switch (status) {
    case 'sincronizando':
      return 'Sincronizando…'
    case 'sincronizado':
      return 'Sincronizado na nuvem'
    case 'pendente':
      return pending ? `Pendente de envio (${pending})` : 'Alterações pendentes'
    case 'conflito':
      return 'Conflito identificado · versões preservadas'
    case 'offline':
      return 'Sem conexão · salvo no aparelho'
    case 'erro':
      return 'Falha ao sincronizar'
    default:
      return 'Conectado'
  }
}

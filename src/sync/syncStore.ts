/**
 * Estado e agenda da sincronização com a nuvem (login, status, gatilhos).
 * Sem login, nada é enviado: o app segue 100% local, como antes.
 */
import { create } from 'zustand'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { getPref, listProjects, loadProject, setLocalChangeListener, setPref, db, deleteProject } from '../persistence/db'
import { useProjectStore } from '../store/projectStore'
import { SYNC_ENABLED } from './config'
import { resetSyncState, syncOnce, type SyncResult } from './engine'

export type SyncStatus = 'desconectado' | 'sincronizando' | 'sincronizado' | 'offline' | 'erro'

interface SyncState {
  enabled: boolean
  ready: boolean
  email: string | null
  status: SyncStatus
  lastSyncAt: string | null
  error: string | null
}

export const useSyncStore = create<SyncState>(() => ({
  enabled: SYNC_ENABLED,
  ready: false,
  email: null,
  status: 'desconectado',
  lastSyncAt: null,
  error: null,
}))

const USER_KEY = 'sync:userId'
const POLL_MS = 30_000

let client: SupabaseClient | null = null
let user: User | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let running: Promise<void> | null = null
let again = false
let started = false

/** Hooks de interface (abrir outro projeto, avisos), registrados por quem inicia a sincronização. */
export interface SyncUIHooks {
  openProject: (id: string) => Promise<void>
  toast: (msg: string, tone?: 'info' | 'sucesso' | 'erro') => void
}
let hooks: SyncUIHooks | null = null

function messageOf(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e)
  if (/failed to fetch|network|load failed/i.test(msg)) return 'Sem conexão com a nuvem. As alterações ficam salvas no aparelho e serão enviadas depois.'
  return msg
}

async function setUser(next: User | null) {
  const prevId = user?.id ?? null
  user = next
  useSyncStore.setState({ email: next?.email ?? null, status: next ? useSyncStore.getState().status : 'desconectado', error: null })
  if (!next) return
  if (next.id !== prevId) {
    const lastUser = await getPref<string | null>(USER_KEY, null)
    if (lastUser !== next.id) {
      await resetSyncState()
      await setPref(USER_KEY, next.id)
    }
    requestSync(0)
  }
}

/** Inicia a sincronização (chamado uma vez, após abrir o banco local). */
export async function startSync(uiHooks: SyncUIHooks) {
  hooks = uiHooks
  if (!SYNC_ENABLED || started) return
  started = true
  try {
    const { getClient } = await import('./remote')
    client = await getClient()
    const { data } = await client.auth.getSession()
    client.auth.onAuthStateChange((_event, session) => {
      // Fora do callback para não travar o cliente de autenticação.
      setTimeout(() => void setUser(session?.user ?? null), 0)
    })
    await setUser(data.session?.user ?? null)
  } catch (e) {
    useSyncStore.setState({ error: messageOf(e) })
  } finally {
    useSyncStore.setState({ ready: true })
  }
  setLocalChangeListener(() => requestSync(2500))
  window.addEventListener('online', () => requestSync(0))
  window.addEventListener('focus', () => requestSync(0))
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') requestSync(0)
  })
  const poll = () => {
    if (document.visibilityState === 'visible') requestSync(0)
    setTimeout(poll, POLL_MS)
  }
  setTimeout(poll, POLL_MS)
}

export function requestSync(delay = 0) {
  if (!user || !client) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    void runSync()
  }, delay)
}

/** Executa uma sincronização completa (uma por vez; pedidos durante a execução são reagendados). */
export async function runSync(): Promise<void> {
  if (!user || !client) return
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      useSyncStore.setState({ status: 'offline' })
      return
    }
    useSyncStore.setState({ status: 'sincronizando', error: null })
    try {
      const ps = useProjectStore.getState()
      if (ps.project && ps.saveState === 'pendente') await ps.saveNow()
      const { createSupabaseRemote } = await import('./remote')
      const firstSync = !(await getPref<boolean>(`sync:done:${user!.id}`, false))
      const result = await syncOnce(createSupabaseRemote(client!, user!.id))
      await afterSync(result, firstSync)
      await setPref(`sync:done:${user!.id}`, true)
      useSyncStore.setState({ status: 'sincronizado', lastSyncAt: new Date().toISOString(), error: null })
    } catch (e) {
      useSyncStore.setState({ status: navigator.onLine === false ? 'offline' : 'erro', error: messageOf(e) })
    }
  })()
  try {
    await running
  } finally {
    running = null
    if (again) {
      again = false
      requestSync(500)
    }
  }
}

/** Atualiza a tela quando a nuvem trouxe mudanças para o projeto aberto. */
async function afterSync(r: SyncResult, firstSync: boolean) {
  const ps = useProjectStore.getState()
  const cur = ps.project
  if (!cur) return
  if (r.conflicts.length) hooks?.toast(`${r.conflicts.length} projeto(s) foram alterados em dois aparelhos ao mesmo tempo. As duas versões foram mantidas ("cópia de conflito").`, 'info')

  // Primeira sincronização num aparelho com apenas a cópia inicial (nunca editada): abre o projeto da nuvem.
  if (firstSync && r.pulled.length) {
    const meta = await db.syncMeta.get(cur.id)
    const pristine = meta ? meta.base === null && meta.dirty === 0 : cur.updatedAt === cur.createdAt
    if (pristine && ps.saveState === 'salvo') {
      const list = await listProjects()
      const target = list.find((p) => p.id !== cur.id)
      if (target) {
        await hooks?.openProject(target.id)
        await deleteProject(cur.id, { fromSync: true })
        hooks?.toast('Projetos da sua conta carregados da nuvem.', 'sucesso')
        return
      }
    }
  }

  if (r.deletedLocal.includes(cur.id)) {
    const list = await listProjects()
    if (list.length) await hooks?.openProject(list[0].id)
    hooks?.toast('O projeto aberto foi excluído em outro aparelho.', 'info')
    return
  }
  if (r.pulled.includes(cur.id)) {
    const now = useProjectStore.getState()
    // Não sobrescreve edições em andamento; elas serão tratadas na próxima sincronização.
    if (now.project?.id === cur.id && now.saveState === 'salvo') {
      const fresh = await loadProject(cur.id)
      if (fresh) {
        now.load(fresh)
        hooks?.toast('Projeto atualizado com alterações feitas em outro aparelho.', 'info')
      }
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

async function ensureClient() {
  if (!client) {
    const { getClient } = await import('./remote')
    client = await getClient()
  }
  return client
}

export async function signIn(email: string, password: string): Promise<string | null> {
  try {
    const c = await ensureClient()
    const { data, error } = await c.auth.signInWithPassword({ email: email.trim(), password })
    if (error) return authError(error.message)
    await setUser(data.user)
    return null
  } catch (e) {
    return messageOf(e)
  }
}

/** Cria a conta. Devolve { error } ou { needsConfirmation } quando o e-mail precisa ser confirmado. */
export async function signUp(email: string, password: string): Promise<{ error?: string; needsConfirmation?: boolean }> {
  try {
    const c = await ensureClient()
    const { data, error } = await c.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: window.location.origin + window.location.pathname } })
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
    await client?.auth.signOut()
  } finally {
    await setUser(null)
  }
}

/** Texto curto do estado da sincronização para a interface. */
export function syncLabel(status: SyncStatus, email: string | null) {
  if (!email) return 'Somente neste aparelho'
  switch (status) {
    case 'sincronizando':
      return 'Sincronizando…'
    case 'sincronizado':
      return 'Sincronizado na nuvem'
    case 'offline':
      return 'Sem internet · salvo no aparelho'
    case 'erro':
      return 'Falha ao sincronizar'
    default:
      return 'Conectado'
  }
}

/**
 * Estado e agenda da sincronização com a nuvem (login, status, gatilhos).
 *
 * Isolamento entre contas: cada identidade tem seu próprio banco local (ver persistence/db.ts).
 * Ao entrar, sair ou trocar de conta, a sincronização em andamento é CANCELADA, o projeto aberto é
 * salvo no espaço da identidade anterior e o app passa a usar o banco da nova identidade.
 * Sem login, nada é enviado: o app segue 100% local, como antes.
 */
import { create } from 'zustand'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import { activeSpace, db, deleteProject, getLocalVersion, getPref, listProjects, loadProject, pendingSyncCount, setLocalChangeListener, setPref, type SpaceId } from '../persistence/db'
import { useProjectStore } from '../store/projectStore'
import { SYNC_ENABLED } from './config'
import { SyncCancelledError, syncOnce, type SyncConflict, type SyncResult } from './engine'

export type SyncStatus = 'desconectado' | 'pendente' | 'sincronizando' | 'sincronizado' | 'offline' | 'erro' | 'conflito'

interface SyncState {
  enabled: boolean
  ready: boolean
  email: string | null
  status: SyncStatus
  lastSyncAt: string | null
  error: string | null
  /** Alterações ainda não confirmadas pela nuvem (projetos, exclusões e fotografias). */
  pending: number
  /** Fotografias que ainda não puderam ser baixadas. */
  pendingImages: number
  /** Conflitos da última sincronização (versões preservadas como cópia). */
  conflicts: SyncConflict[]
}

export const useSyncStore = create<SyncState>(() => ({
  enabled: SYNC_ENABLED,
  ready: false,
  email: null,
  status: 'desconectado',
  lastSyncAt: null,
  error: null,
  pending: 0,
  pendingImages: 0,
  conflicts: [],
}))

const POLL_MS = 30_000
const AUTH_STORAGE_KEY = 'casa-studio-ai-auth'

let client: SupabaseClient | null = null
let user: User | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let running: Promise<void> | null = null
let abort: { aborted: boolean } | null = null
let again = false
let started = false
/** Fila de trocas de identidade (uma por vez, na ordem em que chegaram). */
let identityQueue: Promise<void> = Promise.resolve()

/** Hooks de interface, registrados por quem inicia a sincronização. */
export interface SyncUIHooks {
  openProject: (id: string) => Promise<void>
  toast: (msg: string, tone?: 'info' | 'sucesso' | 'erro') => void
  /** Troca o banco local ativo (conta ↔ sem conta) e recarrega a interface. */
  switchSpace: (space: SpaceId) => Promise<void>
}
let hooks: SyncUIHooks | null = null

function isNetwork(msg: string) {
  return /failed to fetch|network|load failed|fetch failed/i.test(msg)
}
function messageOf(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e)
  if (isNetwork(msg)) return 'Sem conexão com a nuvem. As alterações ficam salvas no aparelho e serão enviadas depois.'
  if (/permission denied|42501/i.test(msg)) return 'A nuvem recusou a gravação (permissão). Os dados continuam salvos neste aparelho.'
  if (/casa_push_project|function .* does not exist|PGRST202/i.test(msg)) return 'A nuvem ainda não foi atualizada para esta versão do app. Os dados continuam salvos neste aparelho.'
  return msg
}

/** Espaço da identidade guardada neste aparelho (lido de forma síncrona na abertura, sem rede). */
export function storedSpace(): SpaceId {
  if (!SYNC_ENABLED) return 'local'
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY)
    const id = raw ? (JSON.parse(raw) as { user?: { id?: string } }).user?.id : null
    return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? `user:${id}` : 'local'
  } catch {
    return 'local'
  }
}

/** Cancela a sincronização em andamento e aguarda seu término. */
async function cancelRunning() {
  if (timer) clearTimeout(timer)
  timer = null
  again = false
  if (abort) abort.aborted = true
  if (running) await running.catch(() => undefined)
}

function setUser(next: User | null): Promise<void> {
  identityQueue = identityQueue.then(() => applyUser(next)).catch((e) => {
    useSyncStore.setState({ error: messageOf(e) })
  })
  return identityQueue
}

async function applyUser(next: User | null) {
  const prevId = user?.id ?? null
  const nextId = next?.id ?? null
  const targetSpace: SpaceId = nextId ? `user:${nextId}` : 'local'
  if (prevId === nextId && activeSpace() === targetSpace) {
    user = next
    useSyncStore.setState({ email: next?.email ?? null })
    return
  }
  // Troca de identidade: nada da sincronização anterior pode continuar.
  await cancelRunning()
  user = next
  useSyncStore.setState({ email: next?.email ?? null, status: next ? 'pendente' : 'desconectado', error: null, conflicts: [], pending: 0, pendingImages: 0, lastSyncAt: null })
  if (activeSpace() !== targetSpace) await hooks?.switchSpace(targetSpace)
  if (next) requestSync(0)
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
  setLocalChangeListener(() => {
    if (user) {
      if (useSyncStore.getState().status !== 'sincronizando') useSyncStore.setState({ status: 'pendente' })
      requestSync(2500)
    }
  })
  window.addEventListener('online', () => requestSync(0))
  window.addEventListener('offline', () => {
    if (user) useSyncStore.setState({ status: 'offline' })
  })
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
  const me = user
  const space = activeSpace()
  if (space !== `user:${me.id}`) return // espaço ainda não trocado: nunca sincroniza o banco errado.
  const targetDb = db
  const signal = { aborted: false }
  abort = signal
  running = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      useSyncStore.setState({ status: 'offline', pending: await pendingSyncCount(targetDb) })
      return
    }
    useSyncStore.setState({ status: 'sincronizando', error: null })
    try {
      const ps = useProjectStore.getState()
      if (ps.project && ps.saveState !== 'salvo') await ps.saveNow()
      const { createSupabaseRemote } = await import('./remote')
      const firstSync = !(await getPref<boolean>(`sync:done:${me.id}`, false))
      const result = await syncOnce(createSupabaseRemote(client!, me.id), { db: targetDb, signal })
      if (signal.aborted || user?.id !== me.id) return
      await afterSync(result, firstSync)
      if (!result.errors.length) await setPref(`sync:done:${me.id}`, true)
      const pending = await pendingSyncCount(targetDb)
      const unsaved = useProjectStore.getState().saveState !== 'salvo'
      const netErr = result.errors.find((e) => isNetwork(e.message))
      let status: SyncStatus = 'sincronizado'
      if (result.errors.length) status = netErr && (typeof navigator === 'undefined' || navigator.onLine === false || result.errors.every((e) => isNetwork(e.message))) ? 'offline' : 'erro'
      else if (result.conflicts.length) status = 'conflito'
      else if (pending > 0 || unsaved) status = 'pendente'
      useSyncStore.setState({
        status,
        pending,
        pendingImages: result.pendingImages,
        conflicts: result.conflicts.length ? result.conflicts : useSyncStore.getState().conflicts,
        lastSyncAt: status === 'sincronizado' || status === 'conflito' ? new Date().toISOString() : useSyncStore.getState().lastSyncAt,
        error: result.errors.length ? messageOf(new Error(result.errors[0].message)) + (result.errors.length > 1 ? ` (+${result.errors.length - 1})` : '') : null,
      })
      // Ainda há algo pendente (ex.: editado durante a sincronização): tenta de novo em breve.
      if (status === 'pendente') again = true
      if (status === 'erro' || status === 'offline') setTimeout(() => requestSync(0), 15_000)
    } catch (e) {
      if (e instanceof SyncCancelledError || signal.aborted) return
      const offline = typeof navigator !== 'undefined' && navigator.onLine === false
      useSyncStore.setState({ status: offline || isNetwork(String(e)) ? 'offline' : 'erro', error: messageOf(e), pending: await pendingSyncCount(targetDb).catch(() => 0) })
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

/** Atualiza a tela quando a nuvem trouxe mudanças para o projeto aberto. */
async function afterSync(r: SyncResult, firstSync: boolean) {
  const ps = useProjectStore.getState()
  const cur = ps.project
  if (!cur) return
  if (r.conflicts.length)
    hooks?.toast(`${r.conflicts.length} projeto(s) foram alterados em dois aparelhos ao mesmo tempo. Nenhuma versão foi descartada: a outra versão foi mantida como "cópia de conflito".`, 'info')
  if (r.pendingImages) hooks?.toast(`${r.pendingImages} fotografia(s) ainda não puderam ser baixadas. Nova tentativa automática em breve.`, 'info')

  // Primeira sincronização com apenas a cópia inicial (nunca editada): abre o projeto da nuvem.
  if (firstSync && r.pulled.length) {
    const meta = await db.syncMeta.get(cur.id)
    const pristine = meta ? meta.revision === null && !meta.legacyBase && meta.dirty === 0 : cur.updatedAt === cur.createdAt
    if (pristine && useProjectStore.getState().saveState === 'salvo' && useProjectStore.getState().project === cur) {
      const list = await listProjects()
      const target = list.find((p) => p.id !== cur.id)
      if (target) {
        await hooks?.openProject(target.id)
        await deleteProject(cur.id)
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
    const fresh = await loadProject(cur.id)
    const version = await getLocalVersion(cur.id)
    const now = useProjectStore.getState()
    // Não sobrescreve edições em andamento (o projeto em memória precisa ser o mesmo objeto, sem alterações).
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

/** Sai da conta: salva, tenta enviar o que falta, encerra a sessão e volta ao espaço sem conta. */
export async function signOut() {
  try {
    await useProjectStore.getState().saveNow()
    if (user && (typeof navigator === 'undefined' || navigator.onLine !== false)) await runSync()
    await cancelRunning()
    // scope 'local': encerra a sessão deste aparelho e apaga o token guardado.
    await client?.auth.signOut({ scope: 'local' })
  } finally {
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY)
    } catch {
      /* sem localStorage */
    }
    await setUser(null)
  }
}

/** Texto curto do estado da sincronização para a interface. */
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

/** Marca os conflitos como vistos (ao abrir a janela de sincronização). */
export function acknowledgeConflicts() {
  const s = useSyncStore.getState()
  useSyncStore.setState({ conflicts: [], status: s.status === 'conflito' ? (s.pending ? 'pendente' : 'sincronizado') : s.status })
}

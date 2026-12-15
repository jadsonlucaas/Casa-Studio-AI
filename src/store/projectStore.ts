import { create } from 'zustand'
import type { Project } from '../domain/schema'
import { activeSpace, saveProject } from '../persistence/db'
import { clearJournal, writeJournal } from '../persistence/journal'

/** Fonte ÚNICA de dados do projeto, compartilhada pelo editor 2D e pelo 3D. */
export type SaveState = 'salvo' | 'pendente' | 'salvando' | 'erro'

const HISTORY_LIMIT = 150

interface ProjectState {
  project: Project | null
  /** Versão local (no banco) em que o projeto aberto se baseia; detecta alterações de outra origem. */
  localVersion: number | null
  past: Project[]
  future: Project[]
  saveState: SaveState
  lastSavedAt: string | null
  saveError: string | null
  /** Carrega projeto (limpa histórico). */
  load: (p: Project, localVersion?: number | null) => void
  unload: () => void
  /**
   * Aplica uma operação. `record: false` é usado durante arrastes contínuos —
   * nesse caso chame `checkpoint()` no início do gesto.
   */
  apply: (fn: (p: Project) => Project, opts?: { record?: boolean }) => void
  checkpoint: () => void
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  saveNow: () => Promise<void>
}

/** Avisado quando uma gravação encontrou o projeto alterado por outra origem e salvou a edição como cópia. */
let conflictListener: ((copy: Project) => void) | null = null
export function setSaveConflictListener(fn: ((copy: Project) => void) | null) {
  conflictListener = fn
}

let saving: Promise<void> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let retryDelay = 2000

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: null,
  localVersion: null,
  past: [],
  future: [],
  saveState: 'salvo',
  lastSavedAt: null,
  saveError: null,
  load: (p, localVersion = null) => set({ project: p, localVersion, past: [], future: [], saveState: 'salvo', lastSavedAt: p.updatedAt, saveError: null }),
  unload: () => set({ project: null, localVersion: null, past: [], future: [], saveState: 'salvo', saveError: null }),
  apply: (fn, opts) => {
    const cur = get().project
    if (!cur) return
    const next = fn(cur)
    if (next === cur) return
    if (opts?.record === false) {
      set({ project: next, saveState: 'pendente' })
    } else {
      set({ project: next, past: [...get().past, cur].slice(-HISTORY_LIMIT), future: [], saveState: 'pendente' })
    }
  },
  checkpoint: () => {
    const cur = get().project
    if (!cur) return
    set({ past: [...get().past, cur].slice(-HISTORY_LIMIT), future: [] })
  },
  undo: () => {
    const { past, project, future } = get()
    if (!project || past.length === 0) return
    const prev = past[past.length - 1]
    set({ project: prev, past: past.slice(0, -1), future: [project, ...future], saveState: 'pendente' })
  },
  redo: () => {
    const { past, project, future } = get()
    if (!project || future.length === 0) return
    const next = future[0]
    set({ project: next, past: [...past, project], future: future.slice(1), saveState: 'pendente' })
  },
  canUndo: () => get().past.length > 0,
  canRedo: () => get().future.length > 0,
  saveNow: async () => {
    // Uma gravação por vez: a seguinte espera a anterior (evita versões fora de ordem).
    while (saving) await saving
    const p = get().project
    if (!p) return
    if (get().saveState === 'salvo') return
    const space = activeSpace()
    const run = (async () => {
      set({ saveState: 'salvando' })
      try {
        const res = await saveProject(p, { expectVersion: get().localVersion })
        if (retryTimer) clearTimeout(retryTimer)
        retryTimer = null
        retryDelay = 2000
        if (res.conflictCopy) {
          // O projeto foi alterado por outra origem (outra aba ou a nuvem) enquanto era editado:
          // a edição foi salva como cópia e passa a ser o projeto aberto. Nada é perdido.
          const copy = res.conflictCopy
          const cur = get().project
          const imgMap = new Map(p.referenceImages.map((img, i) => [img.id, copy.referenceImages[i]?.id ?? img.id]))
          const next = cur === p ? copy : { ...cur!, id: copy.id, name: copy.name, referenceImages: cur!.referenceImages.map((i) => ({ ...i, id: imgMap.get(i.id) ?? i.id })) }
          set({ project: next, localVersion: res.localVersion, past: [], future: [], saveState: cur === p ? 'salvo' : 'pendente', lastSavedAt: new Date().toISOString(), saveError: null })
          clearJournal(space, p.id)
          conflictListener?.(copy)
          return
        }
        if (get().project?.id === p.id) set({ localVersion: res.localVersion })
        // Só marca como salvo se o projeto não mudou durante a gravação.
        if (get().project === p) {
          set({ saveState: 'salvo', lastSavedAt: new Date().toISOString(), saveError: null })
          clearJournal(space, p.id)
        } else set({ saveState: 'pendente' })
      } catch (e) {
        set({ saveState: 'erro', saveError: e instanceof Error ? e.message : String(e) })
        // Nova tentativa automática (com espera crescente); o diário mantém a edição enquanto isso.
        if (retryTimer) clearTimeout(retryTimer)
        retryTimer = setTimeout(() => {
          retryTimer = null
          if (get().saveState === 'erro') void get().saveNow()
        }, retryDelay)
        retryDelay = Math.min(retryDelay * 2, 30_000)
      }
    })()
    saving = run
    try {
      await run
    } finally {
      saving = null
    }
  },
}))

/** Grava de forma SÍNCRONA a edição pendente no diário de recuperação. */
export function journalPending(): boolean {
  const st = useProjectStore.getState()
  if (!st.project || st.saveState === 'salvo') return false
  return writeJournal(activeSpace(), st.project, st.localVersion)
}

let timer: ReturnType<typeof setTimeout> | null = null
let journalTimer: ReturnType<typeof setTimeout> | null = null
let started = false

/**
 * Salvamento automático: grava no IndexedDB ~600 ms após a última alteração.
 * Além disso, mantém o diário síncrono (localStorage) e grava ao sair/ocultar a página.
 */
export function startAutosave(delay = 600) {
  if (started) return
  started = true
  useProjectStore.subscribe((s, prev) => {
    if (s.project && s.project !== prev.project && s.saveState === 'pendente') {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void useProjectStore.getState().saveNow(), delay)
      if (!journalTimer)
        journalTimer = setTimeout(() => {
          journalTimer = null
          journalPending()
        }, 150)
    }
  })
  const flush = () => {
    // Síncrono: garantido mesmo que a página seja encerrada em seguida.
    journalPending()
    // Assíncrono: normalmente conclui; se não concluir, o diário recupera na próxima abertura.
    if (useProjectStore.getState().saveState !== 'salvo') void useProjectStore.getState().saveNow()
  }
  window.addEventListener('pagehide', flush)
  window.addEventListener('beforeunload', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
}

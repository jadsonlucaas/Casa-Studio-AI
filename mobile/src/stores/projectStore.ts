import { create } from 'zustand'
import type { Project } from '@shared/domain/schema'
import { getRepository } from '@/services/persistence'

/**
 * Fonte ÚNICA de dados do projeto aberto, compartilhada pela planta 2D, pelo 3D e pelos painéis.
 * Mesmo modelo da aplicação web: operações puras do domínio + histórico por instantâneos.
 */
export type SaveState = 'salvo' | 'pendente' | 'salvando' | 'erro'

export const HISTORY_LIMIT = 100

interface ProjectState {
  project: Project | null
  /** Versão local (no banco) em que o projeto aberto se baseia; detecta alterações de outra origem (ex.: sincronização). */
  localVersion: number | null
  past: Project[]
  future: Project[]
  saveState: SaveState
  lastSavedAt: string | null
  saveError: string | null
  load: (p: Project, localVersion?: number | null) => void
  unload: () => void
  /** Aplica uma operação. `record: false` durante gestos contínuos (chame `checkpoint()` no início). */
  apply: (fn: (p: Project) => Project, opts?: { record?: boolean }) => void
  checkpoint: () => void
  undo: () => void
  redo: () => void
  saveNow: () => Promise<void>
}

/** Avisado quando a gravação encontrou o projeto alterado por outra origem e salvou a edição como cópia. */
let conflictListener: ((copy: Project) => void) | null = null
export function setSaveConflictListener(fn: ((copy: Project) => void) | null) {
  conflictListener = fn
}
let saving: Promise<void> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null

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
    if (opts?.record === false) set({ project: next, saveState: 'pendente' })
    else set({ project: next, past: [...get().past, cur].slice(-HISTORY_LIMIT), future: [], saveState: 'pendente' })
  },
  checkpoint: () => {
    const cur = get().project
    if (!cur) return
    set({ past: [...get().past, cur].slice(-HISTORY_LIMIT), future: [] })
  },
  undo: () => {
    const { past, project, future } = get()
    if (!project || past.length === 0) return
    set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future], saveState: 'pendente' })
  },
  redo: () => {
    const { past, project, future } = get()
    if (!project || future.length === 0) return
    set({ project: future[0], past: [...past, project], future: future.slice(1), saveState: 'pendente' })
  },
  saveNow: async () => {
    // Uma gravação por vez (evita versões fora de ordem).
    while (saving) await saving
    const p = get().project
    if (!p) return
    const run = (async () => {
      set({ saveState: 'salvando' })
      try {
        const res = await getRepository().save(p, { expectVersion: get().localVersion })
        if (retryTimer) clearTimeout(retryTimer)
        retryTimer = null
        if (res.conflictCopy) {
          const copy = res.conflictCopy
          const cur = get().project
          const imgMap = new Map(p.referenceImages.map((img, i) => [img.id, copy.referenceImages[i]?.id ?? img.id]))
          const next = cur === p || !cur ? copy : { ...cur, id: copy.id, name: copy.name, referenceImages: cur.referenceImages.map((i) => ({ ...i, id: imgMap.get(i.id) ?? i.id })) }
          set({ project: next, localVersion: res.localVersion, past: [], future: [], saveState: cur === p ? 'salvo' : 'pendente', lastSavedAt: new Date().toISOString(), saveError: null })
          conflictListener?.(copy)
          return
        }
        if (get().project?.id === p.id) set({ localVersion: res.localVersion })
        if (get().project === p) set({ saveState: 'salvo', lastSavedAt: new Date().toISOString(), saveError: null })
        else set({ saveState: 'pendente' })
      } catch (e) {
        set({ saveState: 'erro', saveError: e instanceof Error ? e.message : String(e) })
        // Nova tentativa automática; a edição continua em memória enquanto isso.
        if (retryTimer) clearTimeout(retryTimer)
        retryTimer = setTimeout(() => {
          retryTimer = null
          if (get().saveState === 'erro') void get().saveNow()
        }, 3000)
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

let timer: ReturnType<typeof setTimeout> | null = null
let unsubscribe: (() => void) | null = null

/** Salvamento automático no SQLite ~700 ms após a última alteração. Retorna função para parar. */
export function startAutosave(delay = 700) {
  if (unsubscribe) return unsubscribe
  unsubscribe = useProjectStore.subscribe((s, prev) => {
    if (s.project && s.project !== prev.project && s.saveState === 'pendente') {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void useProjectStore.getState().saveNow(), delay)
    }
  })
  return () => {
    if (timer) clearTimeout(timer)
    unsubscribe?.()
    unsubscribe = null
  }
}

/** Grava imediatamente se houver alterações pendentes (app indo para segundo plano). */
export async function flushPendingSave() {
  if (timer) clearTimeout(timer)
  const st = useProjectStore.getState()
  if (st.saveState === 'pendente' || st.saveState === 'erro') await st.saveNow()
}

export const selectCanUndo = (s: ProjectState) => s.past.length > 0
export const selectCanRedo = (s: ProjectState) => s.future.length > 0

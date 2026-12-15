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
  past: Project[]
  future: Project[]
  saveState: SaveState
  lastSavedAt: string | null
  saveError: string | null
  load: (p: Project) => void
  unload: () => void
  /** Aplica uma operação. `record: false` durante gestos contínuos (chame `checkpoint()` no início). */
  apply: (fn: (p: Project) => Project, opts?: { record?: boolean }) => void
  checkpoint: () => void
  undo: () => void
  redo: () => void
  saveNow: () => Promise<void>
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  project: null,
  past: [],
  future: [],
  saveState: 'salvo',
  lastSavedAt: null,
  saveError: null,
  load: (p) => set({ project: p, past: [], future: [], saveState: 'salvo', lastSavedAt: p.updatedAt, saveError: null }),
  unload: () => set({ project: null, past: [], future: [] }),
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
    const p = get().project
    if (!p) return
    set({ saveState: 'salvando' })
    try {
      await getRepository().save(p)
      if (get().project === p) set({ saveState: 'salvo', lastSavedAt: new Date().toISOString(), saveError: null })
      else set({ saveState: 'pendente' })
    } catch (e) {
      set({ saveState: 'erro', saveError: e instanceof Error ? e.message : String(e) })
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

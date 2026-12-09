import { create } from 'zustand'
import type { Project } from '../domain/schema'
import { saveProject } from '../persistence/db'

/** Fonte ÚNICA de dados do projeto, compartilhada pelo editor 2D e pelo 3D. */
export type SaveState = 'salvo' | 'pendente' | 'salvando' | 'erro'

const HISTORY_LIMIT = 150

interface ProjectState {
  project: Project | null
  past: Project[]
  future: Project[]
  saveState: SaveState
  lastSavedAt: string | null
  saveError: string | null
  /** Carrega projeto (limpa histórico). */
  load: (p: Project) => void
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
    const p = get().project
    if (!p) return
    set({ saveState: 'salvando' })
    try {
      await saveProject(p)
      // Só marca como salvo se o projeto não mudou durante a gravação.
      if (get().project === p) set({ saveState: 'salvo', lastSavedAt: new Date().toISOString(), saveError: null })
      else set({ saveState: 'pendente' })
    } catch (e) {
      set({ saveState: 'erro', saveError: e instanceof Error ? e.message : String(e) })
    }
  },
}))

let timer: ReturnType<typeof setTimeout> | null = null
let started = false

/** Salvamento automático: grava no IndexedDB ~600 ms após a última alteração. */
export function startAutosave(delay = 600) {
  if (started) return
  started = true
  useProjectStore.subscribe((s, prev) => {
    if (s.project && s.project !== prev.project && s.saveState === 'pendente') {
      if (timer) clearTimeout(timer)
      timer = setTimeout(() => void useProjectStore.getState().saveNow(), delay)
    }
  })
  window.addEventListener('beforeunload', () => {
    if (useProjectStore.getState().saveState === 'pendente') void useProjectStore.getState().saveNow()
  })
}

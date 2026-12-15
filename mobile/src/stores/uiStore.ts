import { create } from 'zustand'
import type { EntityRef } from '@shared/domain/operations'
import type { Point } from '@shared/domain/schema'

/** Ferramentas da planta adaptadas ao toque. */
export type Tool = 'select' | 'wall' | 'room' | 'measure'

export interface Toast {
  id: number
  kind: 'info' | 'sucesso' | 'erro'
  text: string
}

interface UIState {
  tool: Tool
  /** Pontos em construção (parede em sequência, ambiente, medição). */
  draft: Point[]
  selection: EntityRef | null
  showDimensions: boolean
  toasts: Toast[]
  /** Pedido para enquadrar a planta (incrementa a cada solicitação). */
  fitNonce: number
  setTool: (t: Tool) => void
  setDraft: (d: Point[]) => void
  select: (ref: EntityRef | null) => void
  clearSelection: () => void
  setShowDimensions: (b: boolean) => void
  requestFit: () => void
  toast: (text: string, kind?: Toast['kind']) => void
  dismissToast: (id: number) => void
}

let toastId = 1

/** Estado da INTERFACE (não faz parte do projeto salvo). */
export const useUIStore = create<UIState>((set, get) => ({
  tool: 'select',
  draft: [],
  selection: null,
  showDimensions: true,
  toasts: [],
  fitNonce: 0,
  setTool: (tool) => set({ tool, draft: [], selection: tool === 'select' ? get().selection : null }),
  setDraft: (draft) => set({ draft }),
  select: (selection) => set({ selection }),
  clearSelection: () => set({ selection: null }),
  setShowDimensions: (showDimensions) => set({ showDimensions }),
  requestFit: () => set({ fitNonce: get().fitNonce + 1 }),
  toast: (text, kind = 'info') => {
    const id = toastId++
    set({ toasts: [...get().toasts.slice(-2), { id, kind, text }] })
    const timer = setTimeout(() => get().dismissToast(id), kind === 'erro' ? 6000 : 3200)
    ;(timer as { unref?: () => void }).unref?.()
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}))

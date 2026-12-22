import { create } from 'zustand'
import type { EntityRef } from '../domain/operations'
import type { BlindexMode, OpeningKind, Point } from '../domain/schema'

/** Estado da INTERFACE (não faz parte do projeto salvo). */
export type Tool = 'select' | 'pan' | 'wall' | 'room' | 'measure' | 'opening'
export type ViewMode = '2d' | '3d' | 'split'
export type LeftTab = 'ambientes' | 'paredes' | 'portas' | 'janelas' | 'moveis' | 'eletro' | 'iluminacao' | 'materiais' | 'fotos'

export interface Toast {
  id: number
  kind: 'info' | 'sucesso' | 'erro'
  text: string
}

export interface ContextMenuState {
  x: number
  y: number
  target: EntityRef | null
}

interface UIState {
  tool: Tool
  openingKind: OpeningKind
  /** Ferramenta de abertura inserindo porta/janela de blindex (null = esquadria comum). */
  openingBlindex: BlindexMode | null
  /** Divisória: espessura usada pela ferramenta parede quando ativada pela biblioteca. */
  wallToolPartition: boolean
  selection: EntityRef[]
  hovered: EntityRef | null
  viewMode: ViewMode
  leftTab: LeftTab
  leftWidth: number
  rightWidth: number
  splitRatio: number
  photosPanelOpen: boolean
  photoCompareId: string | null
  cursor: Point | null
  zoom: number
  toasts: Toast[]
  contextMenu: ContextMenuState | null
  dialog: null | 'projects' | 'settings' | 'help' | 'newProject' | 'sync' | 'photos'
  /** Celular: folha aberta (biblioteca/painel esquerdo, propriedades ou menu). */
  mobileSheet: null | 'library' | 'properties' | 'menu'
  setMobileSheet: (s: UIState['mobileSheet']) => void
  setTool: (t: Tool) => void
  startOpeningTool: (k: OpeningKind, blindex?: BlindexMode | null) => void
  select: (refs: EntityRef[]) => void
  toggleSelect: (ref: EntityRef) => void
  clearSelection: () => void
  setHovered: (r: EntityRef | null) => void
  setViewMode: (m: ViewMode) => void
  setLeftTab: (t: LeftTab) => void
  setLeftWidth: (w: number) => void
  setRightWidth: (w: number) => void
  setSplitRatio: (r: number) => void
  setPhotosPanelOpen: (o: boolean) => void
  setPhotoCompareId: (id: string | null) => void
  setCursor: (p: Point | null) => void
  setZoom: (z: number) => void
  toast: (text: string, kind?: Toast['kind']) => void
  dismissToast: (id: number) => void
  openContextMenu: (s: ContextMenuState | null) => void
  setDialog: (d: UIState['dialog']) => void
  setWallToolPartition: (b: boolean) => void
}

const stored = (k: string, fb: number) => {
  const v = Number(typeof localStorage !== 'undefined' ? localStorage.getItem(k) : NaN)
  return Number.isFinite(v) && v > 0 ? v : fb
}

let toastId = 1

export const useUIStore = create<UIState>((set, get) => ({
  tool: 'select',
  openingKind: 'door',
  openingBlindex: null,
  wallToolPartition: false,
  selection: [],
  hovered: null,
  viewMode: 'split',
  leftTab: 'moveis',
  leftWidth: stored('casa.leftWidth', 280),
  rightWidth: stored('casa.rightWidth', 320),
  splitRatio: 0.55,
  photosPanelOpen: false,
  photoCompareId: null,
  cursor: null,
  zoom: 1,
  toasts: [],
  contextMenu: null,
  dialog: null,
  setTool: (t) => set({ tool: t, wallToolPartition: t === 'wall' ? get().wallToolPartition : false }),
  startOpeningTool: (k, blindex = null) => set({ tool: 'opening', openingKind: k, openingBlindex: blindex }),
  select: (refs) => set({ selection: refs }),
  toggleSelect: (ref) => {
    const sel = get().selection
    const exists = sel.some((s) => s.id === ref.id)
    set({ selection: exists ? sel.filter((s) => s.id !== ref.id) : [...sel, ref] })
  },
  clearSelection: () => set({ selection: [] }),
  setHovered: (r) => set({ hovered: r }),
  setViewMode: (m) => set({ viewMode: m }),
  setLeftTab: (t) => set({ leftTab: t }),
  setLeftWidth: (w) => {
    const v = Math.max(200, Math.min(480, w))
    localStorage.setItem('casa.leftWidth', String(v))
    set({ leftWidth: v })
  },
  setRightWidth: (w) => {
    const v = Math.max(260, Math.min(520, w))
    localStorage.setItem('casa.rightWidth', String(v))
    set({ rightWidth: v })
  },
  setSplitRatio: (r) => set({ splitRatio: Math.max(0.2, Math.min(0.8, r)) }),
  setPhotosPanelOpen: (o) => set({ photosPanelOpen: o }),
  setPhotoCompareId: (id) => set({ photoCompareId: id, photosPanelOpen: id ? true : get().photosPanelOpen }),
  setCursor: (p) => set({ cursor: p }),
  setZoom: (z) => set({ zoom: z }),
  toast: (text, kind = 'info') => {
    const id = toastId++
    set({ toasts: [...get().toasts, { id, kind, text }] })
    setTimeout(() => get().dismissToast(id), kind === 'erro' ? 7000 : 3500)
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  openContextMenu: (s) => set({ contextMenu: s }),
  setDialog: (d) => set({ dialog: d }),
  mobileSheet: null,
  setMobileSheet: (m) => set({ mobileSheet: m }),
  setWallToolPartition: (b) => set({ wallToolPartition: b }),
}))

/** Abre "Tirar fotos". Limpa a seleção para o destaque do elemento selecionado não sair nas fotos. */
export function openPhotoStudio() {
  useUIStore.setState({ dialog: 'photos', mobileSheet: null, contextMenu: null, selection: [] })
}

/** Estado da CÂMERA 3D (separado do projeto e da interface geral). */
export type CameraPreset = 'perspectiva' | 'superior' | 'isometrica' | 'interna'

interface CameraState {
  preset: CameraPreset
  /** Incrementado para reaplicar o preset mesmo se for o mesmo. */
  nonce: number
  showWalls: boolean
  showCeiling: boolean
  showFurniture: boolean
  shadows: boolean
  setPreset: (p: CameraPreset) => void
  toggle: (k: 'showWalls' | 'showCeiling' | 'showFurniture' | 'shadows') => void
}

export const useCameraStore = create<CameraState>((set, get) => ({
  preset: 'perspectiva',
  nonce: 0,
  showWalls: true,
  showCeiling: false,
  showFurniture: true,
  shadows: true,
  setPreset: (p) => set({ preset: p, nonce: get().nonce + 1 }),
  toggle: (k) => set({ [k]: !get()[k] } as Partial<CameraState>),
}))

/** Preferências do usuário (persistidas em localStorage). */
interface PrefsState {
  theme: 'claro' | 'escuro'
  setTheme: (t: 'claro' | 'escuro') => void
}

export const usePrefsStore = create<PrefsState>((set) => ({
  theme: (typeof localStorage !== 'undefined' && (localStorage.getItem('casa.theme') as 'claro' | 'escuro')) || 'claro',
  setTheme: (t) => {
    localStorage.setItem('casa.theme', t)
    document.documentElement.classList.toggle('dark', t === 'escuro')
    set({ theme: t })
  },
}))

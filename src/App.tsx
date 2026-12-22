import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { TopBar } from './components/TopBar'
import { StatusBar } from './components/StatusBar'
import { LeftPanel } from './components/panels/LeftPanel'
import { RightPanel } from './components/panels/RightPanel'
import { PhotoPanel } from './components/panels/PhotoPanel'
import { Editor2D } from './components/editor2d/Editor2D'
import { ConfirmDialog, ContextMenu, HelpDialog, NewProjectDialog, ProjectsDialog, SettingsDialog, Toasts } from './components/Dialogs'
import { useProjectStore, startAutosave, setSaveConflictListener } from './store/projectStore'
import { usePrefsStore, useUIStore } from './store/uiStore'
import { bootstrap, migrateLegacyAccountData, openProjectById, setActionNotifier, switchToSpace } from './store/projectActions'
import { startSync, storedSpace } from './sync/syncStore'
import { SYNC_ENABLED } from './sync/config'
import { openSpace } from './persistence/db'
import { SyncDialog } from './components/SyncDialog'
import { deleteSelection, duplicateSelection, nudgeSelection, rotateSelection, toggleLockSelection } from './store/hooks'
import { MousePointer2, Hand, PenLine, Ruler, Square, DoorOpen, AppWindow, Maximize, Image as ImageIcon } from 'lucide-react'
import { IconButton, cn } from './components/ui/primitives'
import { useIsMobile } from './hooks/useIsMobile'
import { MobileNav, MobileSelectionBar, MobileSheets, MobileTopBar } from './components/mobile/MobileShell'

// Carregamento sob demanda do motor 3D (Three.js)
const Viewer3D = lazy(() => import('./components/viewer3d/Viewer3D').then((m) => ({ default: m.Viewer3D })))

const PhotoStudio = lazy(() => import('./components/viewer3d/PhotoStudio').then((m) => ({ default: m.PhotoStudio })))

export default function App() {
  const project = useProjectStore((s) => s.project)
  const [error, setError] = useState<string | null>(null)
  const theme = usePrefsStore((s) => s.theme)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'escuro')
  }, [theme])

  useEffect(() => {
    const toast = (m: string, t?: 'info' | 'sucesso' | 'erro') => useUIStore.getState().toast(m, t)
    setActionNotifier(toast)
    setSaveConflictListener(() => toast('Este projeto foi alterado em outra aba ou aparelho enquanto você editava. Suas alterações foram salvas como "cópia de conflito" e nada foi perdido.', 'info'))
    ;(async () => {
      // Fase 1.1: separa os dados de conta do espaço sem conta (uma vez por aparelho).
      if (SYNC_ENABLED) await migrateLegacyAccountData().catch(() => 0)
      // Abre o espaço da identidade guardada neste aparelho (funciona offline).
      openSpace(storedSpace())
      await bootstrap()
      startAutosave()
      // Sincronização com a nuvem (só age com usuário conectado; falhas não afetam o uso local).
      void startSync({ openProject: openProjectById, toast, switchSpace: switchToSpace })
    })().catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  useShortcuts()
  const mobile = useIsMobile()
  const takingPhotos = useUIStore((s) => s.dialog === 'photos')

  if (error)
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="max-w-md rounded-lg border border-danger/40 bg-panel p-6">
          <h1 className="mb-2 text-lg font-semibold text-danger">Não foi possível abrir o armazenamento local</h1>
          <p className="text-muted">{error}</p>
          <p className="mt-2 text-muted">Verifique se o navegador permite IndexedDB (navegação privada pode bloquear).</p>
        </div>
      </div>
    )
  if (!project)
    return (
      <div className="flex h-full items-center justify-center gap-2 text-muted" data-testid="loading">
        <Loader2 className="animate-spin" size={18} /> Carregando projeto…
      </div>
    )

  const dialogs = (
    <>
      <ProjectsDialog />
      <NewProjectDialog />
      <SettingsDialog />
      <HelpDialog />
      <SyncDialog />
      {takingPhotos && (
        <Suspense fallback={null}>
          <PhotoStudio />
        </Suspense>
      )}
      <ConfirmDialog />
      <ContextMenu />
      <Toasts />
    </>
  )

  if (mobile)
    return (
      <div className="flex h-full flex-col" data-testid="app-ready" data-layout="mobile">
        <MobileTopBar />
        <div className="relative flex min-h-0 flex-1">
          <Workspace mobile />
        </div>
        <MobileNav />
        <MobileSheets />
        {dialogs}
      </div>
    )

  return (
    <div className="flex h-full flex-col" data-testid="app-ready">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        <LeftPanel />
        <Resizer side="left" />
        <Workspace />
        <Resizer side="right" />
        <RightPanel />
      </div>
      <StatusBar />
      {dialogs}
    </div>
  )
}

function Workspace({ mobile = false }: { mobile?: boolean }) {
  const stored = useUIStore((s) => s.viewMode)
  // No celular não há tela dividida: mostra a planta ou o 3D em tela cheia.
  const mode = mobile && stored === 'split' ? '2d' : stored
  const ratio = useUIStore((s) => s.splitRatio)
  const setRatio = useUIStore((s) => s.setSplitRatio)
  const ref = useRef<HTMLDivElement>(null)
  return (
    <main ref={ref} className="relative flex min-w-0 flex-1" data-testid="workspace">
      {mode !== '3d' && (
        <div className="relative min-w-0" style={{ width: mode === 'split' ? `${ratio * 100}%` : '100%' }}>
          <Editor2D />
          {mobile && <MobileSelectionBar />}
          <ToolPalette mobile={mobile} />
        </div>
      )}
      {mode === 'split' && (
        <div
          className="w-1.5 shrink-0 cursor-col-resize bg-border hover:bg-accent"
          role="separator"
          aria-label="Redimensionar divisão 2D/3D"
          onPointerDown={(e) => {
            ;(e.target as Element).setPointerCapture(e.pointerId)
            const move = (ev: PointerEvent) => {
              const r = ref.current!.getBoundingClientRect()
              setRatio((ev.clientX - r.left) / r.width)
            }
            const up = () => {
              window.removeEventListener('pointermove', move)
              window.removeEventListener('pointerup', up)
            }
            window.addEventListener('pointermove', move)
            window.addEventListener('pointerup', up)
          }}
        />
      )}
      {mode !== '2d' && (
        <div className="relative min-w-0 flex-1">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center gap-2 text-muted">
                <Loader2 className="animate-spin" size={16} /> Carregando visualização 3D…
              </div>
            }
          >
            <Viewer3D />
          </Suspense>
        </div>
      )}
      <PhotoPanel />
    </main>
  )
}

function ToolPalette({ mobile = false }: { mobile?: boolean }) {
  const tool = useUIStore((s) => s.tool)
  const setTool = useUIStore((s) => s.setTool)
  const start = useUIStore((s) => s.startOpeningTool)
  const kind = useUIStore((s) => s.openingKind)
  const photos = useUIStore((s) => s.photosPanelOpen)
  const locked = useProjectStore((s) => s.project?.settings.structureLocked)
  return (
    <div
      className={cn(
        'absolute z-20 flex items-center gap-0.5 rounded-xl border border-border bg-panel/95 p-1 shadow-lg backdrop-blur',
        mobile ? 'bottom-2 left-2 right-2 overflow-x-auto [scrollbar-width:none] [&_button]:h-11 [&_button]:w-11 [&_button]:shrink-0' : 'bottom-3 left-1/2 -translate-x-1/2',
      )}
      data-testid="tool-palette"
    >
      <IconButton side="top" label="Selecionar e mover" shortcut="V" icon={<MousePointer2 size={16} />} active={tool === 'select'} onClick={() => setTool('select')} data-testid="tool-select" />
      <IconButton side="top" label="Panorâmica" shortcut="H" icon={<Hand size={16} />} active={tool === 'pan'} onClick={() => setTool('pan')} data-testid="tool-pan" />
      <IconButton side="top" label="Desenhar parede" shortcut="W" icon={<PenLine size={16} />} active={tool === 'wall'} disabled={locked} onClick={() => setTool('wall')} data-testid="palette-wall" />
      <IconButton side="top" label="Desenhar ambiente" icon={<Square size={16} />} active={tool === 'room'} onClick={() => setTool('room')} data-testid="palette-room" />
      <IconButton side="top" label="Inserir porta" shortcut="D" icon={<DoorOpen size={16} />} active={tool === 'opening' && kind === 'door'} disabled={locked} onClick={() => start('door')} data-testid="palette-door" />
      <IconButton side="top" label="Inserir janela" shortcut="J" icon={<AppWindow size={16} />} active={tool === 'opening' && kind === 'window'} disabled={locked} onClick={() => start('window')} data-testid="palette-window" />
      <IconButton side="top" label="Medir distância" shortcut="M" icon={<Ruler size={16} />} active={tool === 'measure'} onClick={() => setTool('measure')} data-testid="tool-measure" />
      <div className="mx-0.5 h-6 w-px bg-border" />
      <IconButton side="top" label="Enquadrar planta" shortcut="F" icon={<Maximize size={16} />} onClick={() => window.dispatchEvent(new Event('casa:fit'))} />
      <IconButton side="top" label="Painel de referências (fotografias)" icon={<ImageIcon size={16} />} active={photos} onClick={() => useUIStore.getState().setPhotosPanelOpen(!photos)} data-testid="toggle-photo-panel" />
    </div>
  )
}

function Resizer({ side }: { side: 'left' | 'right' }) {
  return (
    <div
      className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-accent/60"
      role="separator"
      aria-label={side === 'left' ? 'Redimensionar painel esquerdo' : 'Redimensionar painel direito'}
      onPointerDown={(e) => {
        const ui = useUIStore.getState()
        const startX = e.clientX
        const startW = side === 'left' ? ui.leftWidth : ui.rightWidth
        const move = (ev: PointerEvent) => {
          const dx = ev.clientX - startX
          if (side === 'left') ui.setLeftWidth(startW + dx)
          else ui.setRightWidth(startW - dx)
        }
        const up = () => {
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }}
    />
  )
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (useUIStore.getState().dialog) return
      const ui = useUIStore.getState()
      const ps = useProjectStore.getState()
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (ctrl && k === 'z' && !e.shiftKey) {
        e.preventDefault()
        return ps.undo()
      }
      if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault()
        return ps.redo()
      }
      if (ctrl && k === 's') {
        e.preventDefault()
        void ps.saveNow().then(() => ui.toast('Projeto salvo localmente.', 'sucesso'))
        return
      }
      if (ctrl && k === 'o') {
        e.preventDefault()
        return ui.setDialog('projects')
      }
      if (ctrl && k === 'd') {
        e.preventDefault()
        return duplicateSelection()
      }
      if (ctrl && k === 'a') {
        e.preventDefault()
        return ui.select(ps.project!.items.filter((i) => i.visible).map((i) => ({ type: 'item' as const, id: i.id })))
      }
      if (ctrl) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        return deleteSelection()
      }
      if (e.key === 'Escape' && ui.tool === 'select') return ui.clearSelection()
      if (e.key.startsWith('Arrow') && ui.selection.length) {
        e.preventDefault()
        const step = e.shiftKey ? 0.1 : 0.01
        const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]
        if (d) nudgeSelection(d[0], d[1])
        return
      }
      if (e.key === 'F1') {
        e.preventDefault()
        return ui.setDialog('help')
      }
      const settings = ps.project!.settings
      switch (k) {
        case 'v':
          return ui.setTool('select')
        case 'h':
          return ui.setTool('pan')
        case 'w':
          return ui.setTool('wall')
        case 'm':
          return ui.setTool('measure')
        case 'd':
          return ui.startOpeningTool('door')
        case 'j':
          return ui.startOpeningTool('window')
        case 'r':
          if (ui.selection.some((s) => s.type === 'item')) return rotateSelection(e.shiftKey ? 15 : 90)
          return ui.setTool('room')
        case 'l':
          return toggleLockSelection()
        case 'f':
          return window.dispatchEvent(new Event('casa:fit'))
        case 'g':
          return ps.apply((p) => ({ ...p, settings: { ...settings, showGrid: !settings.showGrid } }))
        case 's':
          return ps.apply((p) => ({ ...p, settings: { ...settings, snap: !settings.snap } }))
        case '1':
          return ui.setViewMode('2d')
        case '2':
          return ui.setViewMode('3d')
        case '3':
          return ui.setViewMode('split')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}

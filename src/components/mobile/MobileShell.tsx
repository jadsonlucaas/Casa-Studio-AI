/**
 * Interface de celular (largura < 768 px): barra superior compacta, navegação inferior
 * e painéis em folhas deslizantes. Usa os mesmos painéis, ações e regras da versão de computador.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import {
  Box,
  Camera,
  Cloud,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  GitBranchPlus,
  Grid3x3,
  Grid2x2Check,
  HelpCircle,
  Home,
  Lock,
  LockOpen,
  Magnet,
  Menu,
  Moon,
  Redo2,
  RotateCw,
  Save,
  Settings,
  SlidersHorizontal,
  Sofa,
  Square,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import { useProjectStore } from '../../store/projectStore'
import { openPhotoStudio, usePrefsStore, useUIStore } from '../../store/uiStore'
import { alignHouseNow, createLayoutAlternative, exportCurrentProject, importProjectFile } from '../../store/projectActions'
import { deleteSelection, duplicateSelection, rotateSelection } from '../../store/hooks'
import { findEntity } from '../../domain/operations'
import type { Unit } from '../../domain/schema'
import { formatLength } from '../../domain/units'
import { cn } from '../ui/primitives'
import { LeftPanel } from '../panels/LeftPanel'
import { SyncIcon } from '../SyncDialog'
import { syncLabel, useSyncStore } from '../../sync/syncStore'
import { RightPanel } from '../panels/RightPanel'

const touchBtn = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-fg active:bg-panel-2 disabled:opacity-35'

export function MobileTopBar() {
  const project = useProjectStore((s) => s.project)
  const canUndo = useProjectStore((s) => s.past.length > 0)
  const canRedo = useProjectStore((s) => s.future.length > 0)
  const saveState = useProjectStore((s) => s.saveState)
  const setDialog = useUIStore((s) => s.setDialog)
  const syncStatus = useSyncStore((s) => s.status)
  const syncEmail = useSyncStore((s) => s.email)
  const syncEnabled = useSyncStore((s) => s.enabled)
  const syncPending = useSyncStore((s) => s.pending)
  return (
    <header className="flex shrink-0 items-center gap-1 border-b border-border bg-panel px-2 pt-[env(safe-area-inset-top)]" data-testid="topbar">
      <div className="flex h-14 min-w-0 flex-1 items-center gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-fg">
          <Home size={17} />
        </div>
        <button className="min-w-0 flex-1 text-left active:opacity-60" onClick={() => setDialog('projects')} data-testid="project-name" aria-label="Abrir ou gerenciar projetos">
          <span className="block truncate text-[15px] font-semibold leading-tight">{project?.name ?? '—'}</span>
          <span
            className={cn('block text-[12px] leading-tight text-muted', saveState === 'erro' && 'text-danger', saveState === 'pendente' && 'text-provisional')}
            data-testid="save-status"
          >
            {project?.layout.parentProjectId ? 'Alternativa · ' : ''}
            {saveState === 'salvo' ? (syncEmail ? syncLabel(syncStatus, syncEmail, syncPending) : 'Salvo no aparelho') : saveState === 'salvando' ? 'Salvando…' : saveState === 'pendente' ? 'Alterações pendentes…' : 'Erro ao salvar'}
          </span>
        </button>
      </div>
      {syncEnabled && (
        <button className={touchBtn} aria-label={`Sincronização: ${syncLabel(syncStatus, syncEmail, syncPending)}`} onClick={() => setDialog('sync')} data-testid="btn-sync">
          <SyncIcon size={20} />
        </button>
      )}
      <button className={touchBtn} aria-label="Desfazer" disabled={!canUndo} onClick={() => useProjectStore.getState().undo()} data-testid="btn-undo">
        <Undo2 size={20} />
      </button>
      <button className={touchBtn} aria-label="Refazer" disabled={!canRedo} onClick={() => useProjectStore.getState().redo()} data-testid="btn-redo">
        <Redo2 size={20} />
      </button>
    </header>
  )
}

function NavButton({ label, icon, active, onClick, testId, dot }: { label: string; icon: ReactNode; active?: boolean; onClick: () => void; testId: string; dot?: boolean }) {
  return (
    <button
      onClick={onClick}
      data-testid={testId}
      aria-pressed={active}
      className={cn('relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium', active ? 'text-accent' : 'text-muted')}
    >
      <span className={cn('flex h-7 w-12 items-center justify-center rounded-full', active && 'bg-accent/15')}>{icon}</span>
      {label}
      {dot && <span className="absolute right-[calc(50%-18px)] top-1.5 h-2 w-2 rounded-full bg-accent" />}
    </button>
  )
}

export function MobileNav() {
  const viewMode = useUIStore((s) => s.viewMode)
  const setViewMode = useUIStore((s) => s.setViewMode)
  const sheet = useUIStore((s) => s.mobileSheet)
  const setSheet = useUIStore((s) => s.setMobileSheet)
  const hasSelection = useUIStore((s) => s.selection.length > 0)
  const is3d = viewMode === '3d'
  const open = (s: typeof sheet) => setSheet(sheet === s ? null : s)
  return (
    <nav className="flex shrink-0 border-t border-border bg-panel pb-[env(safe-area-inset-bottom)]" aria-label="Navegação principal" data-testid="mobile-nav">
      <NavButton
        label="Planta"
        icon={<Square size={20} />}
        active={!is3d && !sheet}
        onClick={() => {
          setViewMode('2d')
          setSheet(null)
        }}
        testId="view-2d"
      />
      <NavButton
        label="3D"
        icon={<Box size={20} />}
        active={is3d && !sheet}
        onClick={() => {
          setViewMode('3d')
          setSheet(null)
        }}
        testId="view-3d"
      />
      <NavButton label="Biblioteca" icon={<Sofa size={20} />} active={sheet === 'library'} onClick={() => open('library')} testId="nav-library" />
      <NavButton label="Propriedades" icon={<SlidersHorizontal size={20} />} active={sheet === 'properties'} onClick={() => open('properties')} testId="nav-properties" dot={hasSelection} />
      <NavButton label="Mais" icon={<Menu size={20} />} active={sheet === 'menu'} onClick={() => open('menu')} testId="nav-menu" />
    </nav>
  )
}

/** Folha inferior com fundo escurecido; fecha ao tocar fora, no X ou com Esc. */
function Sheet({ title, onClose, children, testId, tall = true }: { title: string; onClose: () => void; children: ReactNode; testId: string; tall?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // Ref para onClose: o foco só vai para a folha ao abrir, não a cada renderização (senão sai do campo em edição).
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  useEffect(() => {
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCloseRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  return (
    <div className="fixed inset-0 z-[90] flex flex-col justify-end bg-black/35" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        className={cn('sheet-in flex flex-col rounded-t-2xl border-t border-border bg-panel pb-[env(safe-area-inset-bottom)] shadow-2xl outline-none', tall ? 'h-[82dvh]' : 'max-h-[86dvh]')}
      >
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" aria-hidden />
        <div className="flex shrink-0 items-center justify-between px-4 py-2">
          <h2 className="text-[17px] font-semibold">{title}</h2>
          <button className={touchBtn} aria-label="Fechar" onClick={onClose} data-testid="sheet-close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

function MenuRow({ icon, label, onClick, testId, right }: { icon: ReactNode; label: string; onClick?: () => void; testId?: string; right?: ReactNode }) {
  return (
    <button onClick={onClick} data-testid={testId} className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-[15px] active:bg-panel-2">
      <span className="text-muted">{icon}</span>
      <span className="flex-1">{label}</span>
      {right}
    </button>
  )
}

function Switch({ on }: { on: boolean }) {
  return (
    <span className={cn('relative h-6 w-10 rounded-full transition-colors', on ? 'bg-accent' : 'bg-border')} aria-hidden>
      <span className={cn('absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all', on ? 'left-[18px]' : 'left-0.5')} />
    </span>
  )
}

function MenuSheetBody() {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const setDialog = useUIStore((s) => s.setDialog)
  const setSheet = useUIStore((s) => s.setMobileSheet)
  const toast = useUIStore((s) => s.toast)
  const theme = usePrefsStore((s) => s.theme)
  const setTheme = usePrefsStore((s) => s.setTheme)
  const fileRef = useRef<HTMLInputElement>(null)
  const s = project.settings
  const set = (patch: Partial<typeof s>) => apply((p) => ({ ...p, settings: { ...p.settings, ...patch } }))
  const dialog = (d: Parameters<typeof setDialog>[0]) => {
    setSheet(null)
    setDialog(d)
  }
  return (
    <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">
      <p className="px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Projeto</p>
      <MenuRow icon={<FolderOpen size={20} />} label="Projetos e alternativas" onClick={() => dialog('projects')} testId="btn-open" />
      <MenuRow icon={<Camera size={20} />} label="Tirar fotos da casa" onClick={openPhotoStudio} testId="btn-take-photos" />
      <MenuRow icon={<Cloud size={20} />} label="Sincronizar com outros aparelhos" onClick={() => dialog('sync')} testId="menu-sync" />
      <MenuRow icon={<FilePlus2 size={20} />} label="Novo projeto" onClick={() => dialog('newProject')} testId="btn-new" />
      <MenuRow
        icon={<GitBranchPlus size={20} />}
        label="Criar alternativa de layout"
        testId="btn-alternative"
        onClick={async () => {
          const label = `Alternativa ${new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
          await createLayoutAlternative(project.id, label)
          setSheet(null)
          toast('Alternativa de layout criada. O projeto original não foi alterado.', 'sucesso')
        }}
      />
      <MenuRow
        icon={<Save size={20} />}
        label="Salvar agora"
        testId="btn-save"
        onClick={async () => {
          await useProjectStore.getState().saveNow()
          if (useProjectStore.getState().saveState === 'salvo') toast('Projeto salvo localmente.', 'sucesso')
        }}
      />
      <MenuRow icon={<Download size={20} />} label="Exportar projeto (arquivo)" onClick={() => void exportCurrentProject()} testId="btn-export" />
      <MenuRow icon={<Upload size={20} />} label="Importar projeto (arquivo)" onClick={() => fileRef.current?.click()} testId="btn-import" />
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        data-testid="import-input"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) {
            setSheet(null)
            await importProjectFile(f)
          }
        }}
      />
      <p className="px-4 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wide text-muted">Planta</p>
      <MenuRow icon={<Grid3x3 size={20} />} label={`Grade (${formatLength(s.gridSize, s.unit)})`} onClick={() => set({ showGrid: !s.showGrid })} right={<Switch on={s.showGrid} />} testId="toggle-grid" />
      <MenuRow icon={<Magnet size={20} />} label="Encaixe automático" onClick={() => set({ snap: !s.snap })} right={<Switch on={s.snap} />} testId="toggle-snap" />
      <MenuRow
        icon={s.structureLocked ? <Lock size={20} /> : <LockOpen size={20} />}
        label="Bloquear estrutura"
        onClick={() => set({ structureLocked: !s.structureLocked })}
        right={<Switch on={s.structureLocked} />}
        testId="toggle-structure-lock"
      />
      {!s.structureLocked && (
        <MenuRow
          icon={<Grid2x2Check size={20} />}
          label="Alinhar casa"
          onClick={() => {
            setSheet(null)
            alignHouseNow()
          }}
          testId="align-house"
        />
      )}
      <label className="flex min-h-12 items-center gap-3 px-4 text-[15px]">
        <span className="w-5 text-center text-[13px] font-semibold text-muted">m</span>
        <span className="flex-1">Unidade de medida</span>
        <select className="h-9 rounded-md border border-border bg-panel px-2" value={s.unit} onChange={(e) => set({ unit: e.target.value as Unit })} data-testid="unit-select">
          <option value="m">metros</option>
          <option value="cm">centímetros</option>
          <option value="mm">milímetros</option>
        </select>
      </label>
      <p className="px-4 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wide text-muted">Aplicativo</p>
      <MenuRow
        icon={theme === 'claro' ? <Moon size={20} /> : <Sun size={20} />}
        label={theme === 'claro' ? 'Tema escuro' : 'Tema claro'}
        onClick={() => setTheme(theme === 'claro' ? 'escuro' : 'claro')}
        testId="btn-theme"
      />
      <MenuRow icon={<Settings size={20} />} label="Configurações do projeto" onClick={() => dialog('settings')} testId="btn-settings" />
      <MenuRow icon={<HelpCircle size={20} />} label="Ajuda" onClick={() => dialog('help')} />
    </div>
  )
}

export function MobileSheets() {
  const sheet = useUIStore((s) => s.mobileSheet)
  const setSheet = useUIStore((s) => s.setMobileSheet)
  const close = () => setSheet(null)
  if (sheet === 'library')
    return (
      <Sheet title="Biblioteca" onClose={close} testId="sheet-library">
        <LeftPanel variant="sheet" />
      </Sheet>
    )
  if (sheet === 'properties')
    return (
      <Sheet title="Propriedades" onClose={close} testId="sheet-properties">
        <RightPanel variant="sheet" />
      </Sheet>
    )
  if (sheet === 'menu')
    return (
      <Sheet title="Mais opções" onClose={close} testId="sheet-menu" tall={false}>
        <MenuSheetBody />
      </Sheet>
    )
  return null
}

/** Cartão flutuante com o elemento selecionado e ações rápidas (só no celular). */
export function MobileSelectionBar() {
  const project = useProjectStore((s) => s.project)
  const selection = useUIStore((s) => s.selection)
  const setSheet = useUIStore((s) => s.setMobileSheet)
  if (!project || !selection.length) return null
  const first = findEntity(project, selection[0])
  const title = selection.length > 1 ? `${selection.length} elementos selecionados` : (first && 'name' in first && first.name) || 'Elemento'
  const hasItem = selection.some((r) => r.type === 'item')
  const act = 'inline-flex h-11 w-11 items-center justify-center rounded-lg text-fg active:bg-panel-2'
  return (
    <div className="absolute inset-x-2 bottom-[68px] z-30 flex items-center gap-1 rounded-xl border border-border bg-panel/95 py-1 pl-3 pr-1 shadow-lg backdrop-blur" data-testid="mobile-selection">
      <span className="min-w-0 flex-1 truncate text-[14px] font-medium">{title}</span>
      {hasItem && (
        <button className={act} aria-label="Girar 90°" onClick={() => rotateSelection(90)} data-testid="m-rotate">
          <RotateCw size={19} />
        </button>
      )}
      <button className={act} aria-label="Duplicar" onClick={() => duplicateSelection()} data-testid="m-duplicate">
        <Copy size={19} />
      </button>
      <button className={cn(act, 'text-danger')} aria-label="Excluir" onClick={() => deleteSelection()} data-testid="m-delete">
        <Trash2 size={19} />
      </button>
      <button className="ml-1 inline-flex h-10 items-center gap-1.5 rounded-lg bg-accent px-3 text-[14px] font-medium text-accent-fg" onClick={() => setSheet('properties')} data-testid="m-properties">
        <SlidersHorizontal size={16} /> Editar
      </button>
    </div>
  )
}

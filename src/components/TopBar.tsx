import { useRef, useState } from 'react'
import {
  Box,
  Camera,
  Columns2,
  Download,
  FilePlus2,
  FolderOpen,
  HelpCircle,
  Home,
  Moon,
  Redo2,
  Save,
  Settings,
  Square,
  Sun,
  Undo2,
  Upload,
  GitBranchPlus,
} from 'lucide-react'
import { Button, IconButton, Tip } from './ui/primitives'
import { SyncIcon } from './SyncDialog'
import { syncLabel, useSyncStore } from '../sync/syncStore'
import { useProjectStore } from '../store/projectStore'
import { openPhotoStudio, usePrefsStore, useUIStore } from '../store/uiStore'
import { createLayoutAlternative, exportCurrentProject, importProjectFile, renameProject } from '../store/projectActions'

export function TopBar() {
  const project = useProjectStore((s) => s.project)
  const canUndo = useProjectStore((s) => s.past.length > 0)
  const canRedo = useProjectStore((s) => s.future.length > 0)
  const viewMode = useUIStore((s) => s.viewMode)
  const setViewMode = useUIStore((s) => s.setViewMode)
  const setDialog = useUIStore((s) => s.setDialog)
  const toast = useUIStore((s) => s.toast)
  const theme = usePrefsStore((s) => s.theme)
  const setTheme = usePrefsStore((s) => s.setTheme)
  const fileRef = useRef<HTMLInputElement>(null)
  const [editingName, setEditingName] = useState(false)
  const [name, setName] = useState('')
  const syncStatus = useSyncStore((s) => s.status)
  const syncEmail = useSyncStore((s) => s.email)
  const syncEnabled = useSyncStore((s) => s.enabled)
  const syncPending = useSyncStore((s) => s.pending)

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-border bg-panel px-2" data-testid="topbar">
      <div className="flex items-center gap-2 pr-2">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-accent-fg">
          <Home size={16} />
        </div>
        <span className="hidden text-[13px] font-semibold tracking-tight lg:inline">CASA STUDIO AI</span>
      </div>
      <div className="mx-1 h-6 w-px bg-border" />
      {editingName ? (
        <input
          autoFocus
          data-testid="project-name-input"
          className="h-8 w-64 rounded-md border border-accent bg-panel px-2 text-[13px] outline-none"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => {
            setEditingName(false)
            if (project && name.trim() && name.trim() !== project.name) void renameProject(project.id, name.trim())
          }}
          onKeyDown={(e) => {
            e.stopPropagation()
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
            if (e.key === 'Escape') setEditingName(false)
          }}
        />
      ) : (
        <Tip label="Clique duas vezes para renomear">
          <button
            data-testid="project-name"
            className="max-w-[280px] truncate rounded-md px-2 py-1 text-left text-[13px] font-medium hover:bg-panel-2"
            onDoubleClick={() => {
              setName(project?.name ?? '')
              setEditingName(true)
            }}
          >
            {project?.name ?? '—'}
            {project && project.layout.parentProjectId && <span className="ml-2 rounded bg-planned/10 px-1.5 text-[11px] text-planned">alternativa</span>}
          </button>
        </Tip>
      )}
      <div className="mx-1 h-6 w-px bg-border" />
      <IconButton label="Novo projeto" icon={<FilePlus2 size={16} />} onClick={() => setDialog('newProject')} data-testid="btn-new" />
      <IconButton label="Abrir / gerenciar projetos" shortcut="Ctrl+O" icon={<FolderOpen size={16} />} onClick={() => setDialog('projects')} data-testid="btn-open" />
      <IconButton
        label="Salvar agora"
        shortcut="Ctrl+S"
        icon={<Save size={16} />}
        data-testid="btn-save"
        onClick={async () => {
          await useProjectStore.getState().saveNow()
          if (useProjectStore.getState().saveState === 'salvo') toast('Projeto salvo localmente.', 'sucesso')
        }}
      />
      <IconButton
        label="Criar alternativa de layout (cópia sem alterar o original)"
        icon={<GitBranchPlus size={16} />}
        data-testid="btn-alternative"
        onClick={async () => {
          if (!project) return
          const label = `Alternativa ${new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}`
          await createLayoutAlternative(project.id, label)
          toast('Alternativa de layout criada. O projeto original não foi alterado.', 'sucesso')
        }}
      />
      <div className="mx-1 h-6 w-px bg-border" />
      <IconButton label="Desfazer" shortcut="Ctrl+Z" icon={<Undo2 size={16} />} disabled={!canUndo} onClick={() => useProjectStore.getState().undo()} data-testid="btn-undo" />
      <IconButton label="Refazer" shortcut="Ctrl+Y" icon={<Redo2 size={16} />} disabled={!canRedo} onClick={() => useProjectStore.getState().redo()} data-testid="btn-redo" />
      <div className="mx-1 h-6 w-px bg-border" />
      <div className="flex items-center rounded-md border border-border p-0.5" role="group" aria-label="Modo de visualização">
        <Tip label="Planta baixa 2D" shortcut="1">
          <Button size="sm" variant="ghost" active={viewMode === '2d'} onClick={() => setViewMode('2d')} data-testid="view-2d">
            <Square size={14} /> 2D
          </Button>
        </Tip>
        <Tip label="Ambiente 3D" shortcut="2">
          <Button size="sm" variant="ghost" active={viewMode === '3d'} onClick={() => setViewMode('3d')} data-testid="view-3d">
            <Box size={14} /> 3D
          </Button>
        </Tip>
        <Tip label="Tela dividida 2D + 3D" shortcut="3">
          <Button size="sm" variant="ghost" active={viewMode === 'split'} onClick={() => setViewMode('split')} data-testid="view-split">
            <Columns2 size={14} /> Dividida
          </Button>
        </Tip>
      </div>
      <Tip label="Fotografar a planta 2D e cada ambiente por dentro, de vários ângulos">
        <Button size="sm" variant="outline" className="ml-1 whitespace-nowrap" onClick={openPhotoStudio} data-testid="btn-take-photos">
          <Camera size={14} /> Tirar fotos
        </Button>
      </Tip>
      <div className="flex-1" />
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        data-testid="import-input"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) await importProjectFile(f)
        }}
      />
      {syncEnabled && (
        <Tip label={`${syncLabel(syncStatus, syncEmail, syncPending)} — sincronizar com o celular`}>
          <Button size="sm" variant="ghost" onClick={() => setDialog('sync')} data-testid="btn-sync">
            <SyncIcon size={16} />
            <span className="hidden xl:inline">{syncEmail ? syncLabel(syncStatus, syncEmail, syncPending) : 'Sincronizar'}</span>
          </Button>
        </Tip>
      )}
      <IconButton label="Importar projeto (JSON)" icon={<Upload size={16} />} onClick={() => fileRef.current?.click()} data-testid="btn-import" />
      <IconButton label="Exportar projeto (JSON com fotografias)" icon={<Download size={16} />} onClick={() => void exportCurrentProject()} data-testid="btn-export" />
      <div className="mx-1 h-6 w-px bg-border" />
      <IconButton
        label={theme === 'claro' ? 'Tema escuro' : 'Tema claro'}
        icon={theme === 'claro' ? <Moon size={16} /> : <Sun size={16} />}
        onClick={() => setTheme(theme === 'claro' ? 'escuro' : 'claro')}
        data-testid="btn-theme"
      />
      <IconButton label="Atalhos e ajuda" shortcut="F1" icon={<HelpCircle size={16} />} onClick={() => setDialog('help')} />
      <IconButton label="Configurações do projeto" icon={<Settings size={16} />} onClick={() => setDialog('settings')} data-testid="btn-settings" />
    </header>
  )
}

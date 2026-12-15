import { useEffect, useState } from 'react'
import { Copy, FolderOpen, GitBranch, Pencil, Trash2, CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'
import { useUIStore } from '../store/uiStore'
import { useProjectStore } from '../store/projectStore'
import { listProjects } from '../persistence/db'
import { createNewProject, duplicateProject, openProjectById, removeProject, renameProject, createLayoutAlternative } from '../store/projectActions'
import { Button, Dialog, Field, LengthInput, Select, Toggle, inputCls, cn } from './ui/primitives'
import { confirmAction, useConfirmStore, deleteSelection, duplicateSelection, rotateSelection, toggleLockSelection } from '../store/hooks'
import { formatLength } from '../domain/units'
import type { Unit } from '../domain/schema'

type Row = Awaited<ReturnType<typeof listProjects>>[number]

export function ProjectsDialog() {
  const open = useUIStore((s) => s.dialog === 'projects')
  const setDialog = useUIStore((s) => s.setDialog)
  const toast = useUIStore((s) => s.toast)
  const current = useProjectStore((s) => s.project)
  const [rows, setRows] = useState<Row[]>([])
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const refresh = () => void listProjects().then(setRows)
  useEffect(() => {
    if (open) {
      void useProjectStore.getState().saveNow().then(refresh)
    }
  }, [open])
  const close = () => setDialog(null)
  return (
    <Dialog open={open} onClose={close} title="Projetos" width={720} testId="projects-dialog">
      <div className="mb-3 flex gap-2">
        <Button variant="accent" className="shrink-0" onClick={() => setDialog('newProject')}>
          Novo projeto
        </Button>
        <p className="self-center text-[12px] text-muted">Os projetos ficam salvos neste navegador e, com a sincronização ligada, também na sua conta na nuvem.</p>
      </div>
      <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
        {rows.map((r) => (
          <div key={r.id} className={cn('flex flex-wrap items-center gap-2 px-3 py-2', current?.id === r.id && 'bg-accent/5')} data-testid="project-row">
            <div className="min-w-0 flex-1 max-sm:basis-full">
              {renaming?.id === r.id ? (
                <input
                  autoFocus
                  className={inputCls}
                  value={renaming.name}
                  onChange={(e) => setRenaming({ ...renaming, name: e.target.value })}
                  onKeyDown={async (e) => {
                    e.stopPropagation()
                    if (e.key === 'Enter' && renaming.name.trim()) {
                      await renameProject(r.id, renaming.name.trim())
                      setRenaming(null)
                      refresh()
                    }
                    if (e.key === 'Escape') setRenaming(null)
                  }}
                  data-testid="rename-input"
                />
              ) : (
                <div className="truncate font-medium">
                  {r.name}
                  {current?.id === r.id && <span className="ml-2 text-[11px] text-accent">(aberto)</span>}
                </div>
              )}
              <div className="text-[11px] text-muted">
                {r.parentProjectId ? `Alternativa: ${r.layoutLabel} · ` : ''}
                {r.itemCount} objeto(s) · alterado em {new Date(r.updatedAt).toLocaleString('pt-BR')}
              </div>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={async () => {
                await openProjectById(r.id)
                close()
              }}
              data-testid="project-open"
            >
              <FolderOpen size={13} /> Abrir
            </Button>
            <Button size="icon" variant="ghost" aria-label="Renomear" title="Renomear" onClick={() => setRenaming({ id: r.id, name: r.name })}>
              <Pencil size={14} />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Duplicar"
              title="Duplicar"
              data-testid="project-duplicate"
              onClick={async () => {
                await duplicateProject(r.id)
                toast('Projeto duplicado.', 'sucesso')
                refresh()
              }}
            >
              <Copy size={14} />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              aria-label="Criar alternativa de layout"
              title="Criar alternativa de layout"
              onClick={async () => {
                await createLayoutAlternative(r.id, `Alternativa ${rows.filter((x) => x.parentProjectId === (r.parentProjectId ?? r.id)).length + 1}`)
                toast('Alternativa criada e aberta. O original não foi alterado.', 'sucesso')
                close()
              }}
            >
              <GitBranch size={14} />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="text-danger"
              aria-label="Excluir"
              title="Excluir"
              data-testid="project-delete"
              onClick={async () => {
                const ok = await confirmAction({ title: 'Excluir projeto', message: `Excluir definitivamente o projeto "${r.name}" e suas fotografias? Esta ação não pode ser desfeita. Exporte um backup antes, se necessário.`, confirmLabel: 'Excluir projeto', danger: true })
                if (!ok) return
                await removeProject(r.id)
                toast('Projeto excluído.', 'info')
                refresh()
              }}
            >
              <Trash2 size={14} />
            </Button>
          </div>
        ))}
        {!rows.length && <p className="p-4 text-muted">Nenhum projeto salvo.</p>}
      </div>
    </Dialog>
  )
}

export function NewProjectDialog() {
  const open = useUIStore((s) => s.dialog === 'newProject')
  const setDialog = useUIStore((s) => s.setDialog)
  const [name, setName] = useState('Novo projeto')
  const [tpl, setTpl] = useState<'vazio' | 'residencia'>('vazio')
  return (
    <Dialog open={open} onClose={() => setDialog(null)} title="Novo projeto" width={440} testId="new-project-dialog">
      <div className="flex flex-col gap-3">
        <Field label="Nome do projeto">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-testid="new-project-name" />
        </Field>
        <Field label="Modelo">
          <Select
            value={tpl}
            onChange={setTpl}
            options={[
              { value: 'vazio', label: 'Projeto em branco' },
              { value: 'residencia', label: 'Cópia nova de “Minha Residência — Jadson” (dados iniciais)' },
            ]}
          />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setDialog(null)}>
            Cancelar
          </Button>
          <Button
            variant="accent"
            data-testid="create-project"
            disabled={!name.trim()}
            onClick={async () => {
              await createNewProject(name.trim(), tpl)
              setDialog(null)
              useUIStore.getState().toast('Projeto criado.', 'sucesso')
            }}
          >
            Criar projeto
          </Button>
        </div>
      </div>
    </Dialog>
  )
}

export function SettingsDialog() {
  const open = useUIStore((s) => s.dialog === 'settings')
  const setDialog = useUIStore((s) => s.setDialog)
  const project = useProjectStore((s) => s.project)
  const apply = useProjectStore((s) => s.apply)
  if (!project) return null
  const s = project.settings
  const set = (patch: Partial<typeof s>) => apply((p) => ({ ...p, settings: { ...p.settings, ...patch } }))
  return (
    <Dialog open={open} onClose={() => setDialog(null)} title="Configurações do projeto" width={480} testId="settings-dialog">
      <div className="flex flex-col gap-3">
        <Field label="Unidade de medida">
          <Select<Unit>
            value={s.unit}
            onChange={(unit) => set({ unit })}
            options={[
              { value: 'm', label: 'Metros (m)' },
              { value: 'cm', label: 'Centímetros (cm)' },
              { value: 'mm', label: 'Milímetros (mm)' },
            ]}
          />
        </Field>
        <Field label="Passo da grade / encaixe">
          <Select
            value={String(s.gridSize)}
            onChange={(v) => set({ gridSize: Number(v) })}
            options={[0.01, 0.05, 0.1, 0.25, 0.5].map((g) => ({ value: String(g), label: formatLength(g, s.unit) }))}
          />
        </Field>
        <Toggle label="Exibir grade" checked={s.showGrid} onChange={(b) => set({ showGrid: b })} />
        <Toggle label="Encaixe automático" checked={s.snap} onChange={(b) => set({ snap: b })} />
        <Toggle label="Exibir cotas automáticas" checked={s.showDimensions} onChange={(b) => set({ showDimensions: b })} testId="toggle-dimensions" />
        <Toggle label="Bloquear estrutura (paredes, aberturas, ambientes)" checked={s.structureLocked} onChange={(b) => set({ structureLocked: b })} />
        <Field label="Altura padrão de novas paredes">
          <LengthInput meters={s.defaultWallHeight} unit={s.unit} max={10} onCommit={(m) => set({ defaultWallHeight: m })} />
        </Field>
        <p className="text-[11.5px] text-muted">Os dados ficam armazenados neste navegador (IndexedDB) e o app funciona sem internet. Só quando você entra numa conta em “Sincronizar” os projetos e fotografias são copiados para a nuvem, para abrir no celular e em outros aparelhos.</p>
      </div>
    </Dialog>
  )
}

const SHORTCUTS: [string, string][] = [
  ['V', 'Ferramenta seleção'],
  ['H ou Espaço + arrastar', 'Panorâmica'],
  ['W', 'Desenhar parede'],
  ['R (sem seleção)', 'Desenhar ambiente'],
  ['M', 'Medir distância'],
  ['D / J', 'Inserir porta / janela'],
  ['R / Shift+R (com seleção)', 'Girar 90° / girar 15°'],
  ['Setas (Shift = 10 cm)', 'Mover seleção 1 cm'],
  ['Delete / Backspace', 'Excluir seleção'],
  ['Ctrl+D', 'Duplicar'],
  ['L', 'Bloquear/desbloquear seleção'],
  ['Ctrl+Z / Ctrl+Y', 'Desfazer / refazer'],
  ['Ctrl+S', 'Salvar'],
  ['Ctrl+A', 'Selecionar todos os objetos'],
  ['1 / 2 / 3', 'Visualização 2D / 3D / dividida'],
  ['F', 'Enquadrar a planta'],
  ['G / S', 'Grade / encaixe'],
  ['Esc', 'Cancelar ferramenta / limpar seleção'],
  ['Roda do mouse', 'Zoom (2D e 3D)'],
  ['Botão direito', 'Menu de contexto (2D) / girar câmera (3D: botão esquerdo)'],
]

export function HelpDialog() {
  const open = useUIStore((s) => s.dialog === 'help')
  const setDialog = useUIStore((s) => s.setDialog)
  return (
    <Dialog open={open} onClose={() => setDialog(null)} title="Atalhos de teclado e ajuda" width={560}>
      <table className="w-full text-[12.5px]">
        <tbody>
          {SHORTCUTS.map(([k, d]) => (
            <tr key={k} className="border-b border-border/60">
              <td className="py-1 pr-3">
                <kbd className="rounded border border-border bg-panel-2 px-1.5 py-0.5 font-mono text-[11px]">{k}</kbd>
              </td>
              <td className="py-1">{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[12px] text-muted">
        No 3D: clique para selecionar; clique e arraste um objeto já selecionado para movê-lo sobre o piso; botão esquerdo gira a câmera, direito move, roda aproxima. Na perspectiva interna, use as setas para andar.
      </p>
    </Dialog>
  )
}

export function ConfirmDialog() {
  const st = useConfirmStore()
  const close = (v: boolean) => {
    st.resolve?.(v)
    useConfirmStore.setState({ open: false, resolve: null })
  }
  return (
    <Dialog open={st.open} onClose={() => close(false)} title={st.title} width={420} testId="confirm-dialog">
      <p className="mb-4 text-[13px]">{st.message}</p>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={() => close(false)}>
          Cancelar
        </Button>
        <Button variant={st.danger ? 'danger' : 'accent'} onClick={() => close(true)} data-testid="confirm-ok" autoFocus>
          {st.confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}

export function Toasts() {
  const toasts = useUIStore((s) => s.toasts)
  const dismiss = useUIStore((s) => s.dismissToast)
  return (
    <div className="pointer-events-none fixed bottom-12 right-4 z-[200] flex w-[360px] flex-col gap-2 max-md:inset-x-3 max-md:bottom-auto max-md:top-[calc(env(safe-area-inset-top)+64px)] max-md:w-auto" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.kind === 'erro' ? 'alert' : 'status'}
          data-testid={`toast-${t.kind}`}
          className={cn(
            'fade-in pointer-events-auto flex items-start gap-2 rounded-lg border bg-panel px-3 py-2 text-[12.5px] shadow-lg',
            t.kind === 'erro' ? 'border-danger/40' : t.kind === 'sucesso' ? 'border-existing/40' : 'border-border',
          )}
        >
          {t.kind === 'erro' ? <AlertTriangle size={15} className="mt-0.5 shrink-0 text-danger" /> : t.kind === 'sucesso' ? <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-existing" /> : <Info size={15} className="mt-0.5 shrink-0 text-muted" />}
          <span className="flex-1">{t.text}</span>
          <button onClick={() => dismiss(t.id)} aria-label="Fechar aviso" className="text-muted">
            <X size={13} />
          </button>
        </div>
      ))}
    </div>
  )
}

export function ContextMenu() {
  const cm = useUIStore((s) => s.contextMenu)
  const close = () => useUIStore.getState().openContextMenu(null)
  useEffect(() => {
    if (!cm) return
    const h = () => close()
    window.addEventListener('mousedown', h)
    window.addEventListener('wheel', h)
    return () => {
      window.removeEventListener('mousedown', h)
      window.removeEventListener('wheel', h)
    }
  }, [cm])
  if (!cm) return null
  const isItem = cm.target?.type === 'item'
  const entries: { label: string; key?: string; action: () => void; danger?: boolean; show?: boolean }[] = [
    { label: 'Duplicar', key: 'Ctrl+D', action: duplicateSelection, show: cm.target?.type !== 'room' && cm.target?.type !== 'measurement' },
    { label: 'Girar 90°', key: 'R', action: () => rotateSelection(90), show: isItem },
    { label: 'Girar −90°', action: () => rotateSelection(-90), show: isItem },
    { label: 'Bloquear / desbloquear', key: 'L', action: toggleLockSelection, show: cm.target?.type !== 'measurement' },
    { label: 'Comparar com fotografia', action: () => useUIStore.getState().setPhotosPanelOpen(true), show: cm.target?.type === 'room' },
    { label: 'Excluir', key: 'Del', action: deleteSelection, danger: true },
  ]
  return (
    <div className="fade-in fixed z-[150] min-w-[200px] rounded-lg border border-border bg-panel py-1 shadow-xl" style={{ left: cm.x, top: cm.y }} onMouseDown={(e) => e.stopPropagation()} role="menu" data-testid="context-menu">
      {entries
        .filter((e) => e.show !== false)
        .map((e) => (
          <button
            key={e.label}
            role="menuitem"
            className={cn('flex w-full items-center justify-between px-3 py-1.5 text-left text-[12.5px] hover:bg-panel-2', e.danger && 'text-danger')}
            onClick={() => {
              e.action()
              close()
            }}
          >
            {e.label}
            {e.key && <span className="text-[11px] text-muted">{e.key}</span>}
          </button>
        ))}
    </div>
  )
}

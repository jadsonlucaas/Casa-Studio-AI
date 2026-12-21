import { useMemo, useState } from 'react'
import {
  BrickWall,
  DoorOpen,
  Image as ImageIcon,
  Lamp,
  LayoutGrid,
  Microwave,
  Palette,
  Plus,
  Search,
  Sofa,
  AppWindow,
  PenLine,
  Lock,
  LockOpen,
  Eye,
  EyeOff,
  Grid2x2Check,
} from 'lucide-react'
import { useProjectStore } from '../../store/projectStore'
import { alignHouseNow } from '../../store/projectActions'
import { roomRect } from '../../domain/roomResize'
import { useUIStore, type LeftTab } from '../../store/uiStore'
import { CATALOG, GROUP_LABEL, type CatalogEntry, type LibraryGroup } from '../../domain/catalog'
import { MATERIALS, MATERIAL_CATEGORY_LABEL, finishFrom, type MaterialCategory } from '../../domain/materials'
import { makeItemFromCatalog, makeOpening } from '../../domain/factory'
import { basinPlacement, pickCounterForBasin } from '../../domain/basin'
import { addItem, addOpening, updateItem, updateRoom, updateWall, updateOpening, type EntityRef } from '../../domain/operations'
import { polygonCentroid, pointInPolygon, roomStats } from '../../domain/geometry'
import { formatArea, formatLength } from '../../domain/units'
import { isProvisional, type Project } from '../../domain/schema'
import { Badge, Button, Field, LengthInput, Section, Tip, cn, inputCls } from '../ui/primitives'
import { PhotosTab } from './PhotosTab'
import { ensureEditable } from '../../store/hooks'

const TABS: { id: LeftTab; label: string; icon: React.ReactNode }[] = [
  { id: 'ambientes', label: 'Ambientes', icon: <LayoutGrid size={16} /> },
  { id: 'paredes', label: 'Paredes', icon: <BrickWall size={16} /> },
  { id: 'portas', label: 'Portas', icon: <DoorOpen size={16} /> },
  { id: 'janelas', label: 'Janelas', icon: <AppWindow size={16} /> },
  { id: 'moveis', label: 'Móveis', icon: <Sofa size={16} /> },
  { id: 'eletro', label: 'Eletrodomésticos', icon: <Microwave size={16} /> },
  { id: 'iluminacao', label: 'Iluminação', icon: <Lamp size={16} /> },
  { id: 'materiais', label: 'Materiais', icon: <Palette size={16} /> },
  { id: 'fotos', label: 'Fotografias de referência', icon: <ImageIcon size={16} /> },
]

export function LeftPanel({ variant = 'side' }: { variant?: 'side' | 'sheet' }) {
  const tab = useUIStore((s) => s.leftTab)
  const setTab = useUIStore((s) => s.setLeftTab)
  const width = useUIStore((s) => s.leftWidth)
  const body = (
    <>
      {tab === 'ambientes' && <RoomsTab />}
      {tab === 'paredes' && <WallsTab />}
      {tab === 'portas' && <OpeningsTab kind="door" />}
      {tab === 'janelas' && <OpeningsTab kind="window" />}
      {tab === 'moveis' && <LibraryTab groups={['sala', 'cozinha', 'quarto', 'banheiro', 'estrutural', 'utilidades']} filterKind={(c) => c.kind !== 'appliance' && c.kind !== 'lighting'} />}
      {tab === 'eletro' && <LibraryTab groups={['cozinha', 'sala', 'quarto', 'banheiro', 'eletro']} filterKind={(c) => c.kind === 'appliance'} />}
      {tab === 'iluminacao' && <LibraryTab groups={['iluminacao']} filterKind={(c) => c.kind === 'lighting'} />}
      {tab === 'materiais' && <MaterialsTab />}
      {tab === 'fotos' && <PhotosTab />}
    </>
  )
  if (variant === 'sheet') {
    // Celular: categorias em uma faixa rolável horizontal, conteúdo em largura total.
    return (
      <div className="flex min-h-0 flex-1 flex-col" data-testid="left-panel">
        <nav className="scroll-thin flex shrink-0 gap-1.5 overflow-x-auto border-b border-border px-3 pb-2" aria-label="Categorias">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              data-testid={`tab-${t.id}`}
              aria-pressed={tab === t.id}
              className={cn(
                'flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium',
                tab === t.id ? 'border-accent/40 bg-accent/15 text-accent' : 'border-border bg-panel-2 text-fg',
              )}
            >
              {t.icon}
              {t.id === 'fotos' ? 'Fotos' : t.label}
            </button>
          ))}
        </nav>
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4">{body}</div>
      </div>
    )
  }
  return (
    <aside className="flex shrink-0 border-r border-border bg-panel" style={{ width }} data-testid="left-panel">
      <nav className="flex w-11 shrink-0 flex-col items-center gap-1 border-r border-border py-2" aria-label="Categorias">
        {TABS.map((t) => (
          <Tip key={t.id} label={t.label} side="right">
            <Button variant="ghost" size="icon" active={tab === t.id} aria-label={t.label} onClick={() => setTab(t.id)} data-testid={`tab-${t.id}`}>
              {t.icon}
            </Button>
          </Tip>
        ))}
      </nav>
      <div className="scroll-thin min-w-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-10 border-b border-border bg-panel px-3 py-2 text-[13px] font-semibold">{TABS.find((t) => t.id === tab)?.label}</div>
        {body}
      </div>
    </aside>
  )
}

function StatusBadges({ e }: { e: { status: 'existente' | 'planejado'; verification: Project['items'][number]['verification'] } }) {
  return (
    <span className="flex gap-1">
      {e.status === 'existente' ? <Badge tone="existing">Existente</Badge> : <Badge tone="planned">Planejado</Badge>}
      {isProvisional(e) && (
        <Badge tone="provisional" title={e.verification.note}>
          Provisório
        </Badge>
      )}
    </span>
  )
}

function EntityRow({ refx, name, sub, entity }: { refx: EntityRef; name: string; sub?: string; entity: { status: 'existente' | 'planejado'; verification: Project['items'][number]['verification']; locked: boolean; visible: boolean } }) {
  const selected = useUIStore((s) => s.selection.some((r) => r.id === refx.id))
  const apply = useProjectStore((s) => s.apply)
  const toggle = (k: 'locked' | 'visible') =>
    apply((p) => {
      const v = !entity[k]
      if (refx.type === 'item') return updateItem(p, refx.id, { [k]: v })
      if (refx.type === 'wall') return updateWall(p, refx.id, { [k]: v })
      if (refx.type === 'opening') return updateOpening(p, refx.id, { [k]: v })
      if (refx.type === 'room') return updateRoom(p, refx.id, { [k]: v })
      return p
    })
  return (
    <div
      className={cn('group flex cursor-pointer items-center gap-2 border-b border-border/60 px-3 py-1.5 hover:bg-panel-2', selected && 'bg-accent/10')}
      onClick={(e) => (e.shiftKey ? useUIStore.getState().toggleSelect(refx) : useUIStore.getState().select([refx]))}
      data-testid={`row-${refx.type}`}
    >
      <div className="min-w-0 flex-1">
        <div className="truncate text-[12.5px]">{name}</div>
        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-muted">
          <StatusBadges e={entity} />
          {sub && <span className="truncate">{sub}</span>}
        </div>
      </div>
      <button
        aria-label={entity.visible ? 'Ocultar' : 'Exibir'}
        title={entity.visible ? 'Ocultar' : 'Exibir'}
        className="rounded p-1 text-muted hover:bg-border/50"
        onClick={(e) => {
          e.stopPropagation()
          toggle('visible')
        }}
      >
        {entity.visible ? <Eye size={13} /> : <EyeOff size={13} />}
      </button>
      <button
        aria-label={entity.locked ? 'Desbloquear' : 'Bloquear'}
        title={entity.locked ? 'Desbloquear' : 'Bloquear'}
        className={cn('rounded p-1 hover:bg-border/50', entity.locked ? 'text-provisional' : 'text-muted')}
        onClick={(e) => {
          e.stopPropagation()
          toggle('locked')
        }}
      >
        {entity.locked ? <Lock size={13} /> : <LockOpen size={13} />}
      </button>
    </div>
  )
}

function RoomsTab() {
  const project = useProjectStore((s) => s.project)!
  const setTool = useUIStore((s) => s.setTool)
  return (
    <div>
      <div className="p-3">
        <Button variant="outline" className="w-full" onClick={() => setTool('room')} data-testid="tool-room">
          <PenLine size={14} /> Desenhar ambiente (R)
        </Button>
      </div>
      {project.rooms.map((r) => {
        const st = roomStats(r, project.items)
        return (
          <EntityRow
            key={r.id}
            refx={{ type: 'room', id: r.id }}
            name={r.name}
            sub={(() => {
              const rc = roomRect(r)
              const dims = rc ? `${formatLength(rc.width, project.settings.unit)} × ${formatLength(rc.depth, project.settings.unit)} · ` : ''
              return `${dims}${formatArea(st.area)} · livre ${formatArea(st.free)}`
            })()}
            entity={r}
          />
        )
      })}
      {!project.rooms.length && <p className="p-3 text-muted">Nenhum ambiente. Use “Desenhar ambiente”.</p>}
    </div>
  )
}

function WallsTab() {
  const project = useProjectStore((s) => s.project)!
  const setTool = useUIStore((s) => s.setTool)
  const setPartition = useUIStore((s) => s.setWallToolPartition)
  const apply = useProjectStore((s) => s.apply)
  const s = project.settings
  return (
    <div>
      <div className="flex flex-col gap-2 p-3">
        <Button variant="outline" onClick={() => setTool('wall')} data-testid="tool-wall" disabled={s.structureLocked}>
          <PenLine size={14} /> Desenhar parede (W)
        </Button>
        <Button
          variant="outline"
          disabled={s.structureLocked}
          onClick={() => {
            setTool('wall')
            setPartition(true)
          }}
        >
          <PenLine size={14} /> Desenhar divisória (8 cm)
        </Button>
        <Field label="Espessura padrão de novas paredes">
          <LengthInput meters={s.defaultWallThickness} unit={s.unit} max={1} onCommit={(m) => apply((p) => ({ ...p, settings: { ...p.settings, defaultWallThickness: m } }))} />
        </Field>
        <Button
          variant={s.structureLocked ? 'accent' : 'outline'}
          data-testid="lock-structure-btn"
          onClick={() => apply((p) => ({ ...p, settings: { ...p.settings, structureLocked: !p.settings.structureLocked } }))}
        >
          {s.structureLocked ? <Lock size={14} /> : <LockOpen size={14} />} {s.structureLocked ? 'Estrutura bloqueada' : 'Bloquear estrutura (paredes)'}
        </Button>
        <Button
          variant="outline"
          data-testid="align-house-btn"
          disabled={s.structureLocked}
          title="Endireita paredes quase retas, alinha com a casa e fecha os cantos; encosta portas e janelas no canto e endireita móveis tortos. Paredes da casa com medidas confirmadas e paredes bloqueadas não mudam."
          onClick={alignHouseNow}
        >
          <Grid2x2Check size={14} /> Alinhar casa
        </Button>
      </div>
      {project.walls.map((w) => (
        <EntityRow key={w.id} refx={{ type: 'wall', id: w.id }} name={w.name} sub={formatLength(Math.hypot(w.end.x - w.start.x, w.end.y - w.start.y), s.unit)} entity={w} />
      ))}
    </div>
  )
}

function OpeningsTab({ kind }: { kind: 'door' | 'window' }) {
  const project = useProjectStore((s) => s.project)!
  const start = useUIStore((s) => s.startOpeningTool)
  const sel = useUIStore((s) => s.selection)
  const apply = useProjectStore((s) => s.apply)
  const list = project.openings.filter((o) => (kind === 'door' ? o.kind !== 'window' : o.kind === 'window'))
  const selectedWall = sel.length === 1 && sel[0].type === 'wall' ? project.walls.find((w) => w.id === sel[0].id) : undefined
  return (
    <div>
      <div className="flex flex-col gap-2 p-3">
        <Button variant="outline" onClick={() => start(kind)} disabled={project.settings.structureLocked} data-testid={`tool-${kind}`}>
          <Plus size={14} /> Inserir {kind === 'door' ? 'porta' : 'janela'} (clique na parede)
        </Button>
        <Button variant="outline" onClick={() => start(kind, kind === 'door' ? 'abrir' : 'correr')} disabled={project.settings.structureLocked} data-testid={`tool-${kind}-blindex`}>
          <Plus size={14} /> Inserir {kind === 'door' ? 'porta' : 'janela'} de blindex
        </Button>
        {kind === 'door' && (
          <Button variant="outline" onClick={() => start('opening')} disabled={project.settings.structureLocked}>
            <Plus size={14} /> Inserir abertura / passagem
          </Button>
        )}
        {selectedWall && (
          <Button
            variant="ghost"
            onClick={() => {
              if (!ensureEditable([{ type: 'wall', id: selectedWall.id }]).length) return
              const L = Math.hypot(selectedWall.end.x - selectedWall.start.x, selectedWall.end.y - selectedWall.start.y)
              const o = makeOpening({ kind, wallId: selectedWall.id, offset: L / 2 })
              apply((p) => addOpening(p, o))
              useUIStore.getState().select([{ type: 'opening', id: o.id }])
            }}
          >
            Inserir no centro da parede selecionada
          </Button>
        )}
      </div>
      {list.map((o) => (
        <EntityRow key={o.id} refx={{ type: 'opening', id: o.id }} name={o.name} sub={`${formatLength(o.width, project.settings.unit)} × ${formatLength(o.height, project.settings.unit)}${o.blindex ? ' · blindex' : ''}`} entity={o} />
      ))}
      {!list.length && <p className="p-3 text-muted">Nenhuma {kind === 'door' ? 'porta' : 'janela'} cadastrada.</p>}
    </div>
  )
}

/** Posição para inserir um novo objeto: centro do ambiente selecionado ou centro da vista 2D. */
function insertionPoint(project: Project): { x: number; y: number } {
  const sel = useUIStore.getState().selection
  const room = sel.length === 1 && sel[0].type === 'room' ? project.rooms.find((r) => r.id === sel[0].id) : undefined
  if (room) return polygonCentroid(room.polygon)
  const v = window.__CASA_2D__?.getView()
  const el = document.querySelector('[data-testid="editor-2d"]') as HTMLElement | null
  if (v && el) {
    const sc = 100 * v.zoom
    const p = { x: (el.clientWidth / 2 - v.x) / sc, y: (el.clientHeight / 2 - v.y) / sc }
    if (project.rooms.some((r) => pointInPolygon(p, r.polygon))) return { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }
  }
  const r0 = project.rooms[project.rooms.length - 1]
  return r0 ? polygonCentroid(r0.polygon) : { x: 0, y: 0 }
}

export function addCatalogItem(entry: CatalogEntry, overrides: Partial<Project['items'][number]> = {}) {
  const project = useProjectStore.getState().project!
  const pos = insertionPoint(project)
  // Cuba: vai direto para o tampo da bancada (selecionada, sob o ponto ou a última cadastrada).
  const counter = entry.shape === 'basin' ? pickCounterForBasin(project, useUIStore.getState().selection.map((r) => r.id), pos) : undefined
  const placed = counter ? { floorId: counter.floorId, ...basinPlacement(counter, entry) } : {}
  const it = makeItemFromCatalog(entry.id, project.floors[0].id, pos, { ...placed, ...overrides })
  useProjectStore.getState().apply((p) => addItem(p, it))
  useUIStore.getState().select([{ type: 'item', id: it.id }])
  if (entry.shape === 'basin')
    useUIStore.getState().toast(
      counter ? `"${it.name}" colocada sobre "${counter.name}". Arraste para ajustar a posição; ela continua no tampo.` : `"${it.name}" adicionada. Arraste-a para cima de uma bancada para encaixá-la no tampo.`,
      counter ? 'sucesso' : 'info',
    )
  else useUIStore.getState().toast(`"${it.name}" adicionado como item planejado.`, 'sucesso')
  // No celular, fecha a folha para mostrar o item na planta.
  if (useUIStore.getState().mobileSheet === 'library') useUIStore.getState().setMobileSheet(null)
  return it
}

function LibraryTab({ groups, filterKind }: { groups: LibraryGroup[]; filterKind: (c: CatalogEntry) => boolean }) {
  const [q, setQ] = useState('')
  const project = useProjectStore((s) => s.project)!
  const [custom, setCustom] = useState({ name: 'Móvel personalizado', w: 1, d: 0.5, h: 0.8 })
  const items = useMemo(() => CATALOG.filter(filterKind).filter((c) => c.name.toLowerCase().includes(q.toLowerCase())), [q, filterKind])
  const showCustom = groups.includes('utilidades')
  return (
    <div>
      <div className="p-3 pb-1">
        <div className="relative">
          <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-muted" />
          <input className={cn(inputCls, 'pl-7')} placeholder="Buscar objeto…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.stopPropagation()} data-testid="library-search" />
        </div>
        <p className="mt-2 text-[11px] text-muted">Os objetos só entram no projeto quando você clica em adicionar. Modelos genéricos e proporcionais — não representam produtos reais.</p>
      </div>
      {groups.map((g) => {
        const list = items.filter((c) => c.group === g)
        if (!list.length) return null
        return (
          <div key={g} className="px-3 pb-2">
            <h4 className="py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">{GROUP_LABEL[g]}</h4>
            <div className="grid grid-cols-1 gap-1">
              {list.map((c) => (
                <button
                  key={c.id}
                  className="flex items-center justify-between rounded-md border border-border px-2 py-1.5 text-left hover:border-accent hover:bg-accent/5"
                  onClick={() => addCatalogItem(c)}
                  data-testid={`lib-${c.id}`}
                  title={`Adicionar ${c.name}`}
                >
                  <span className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-sm border border-border" style={{ background: c.color }} />
                    <span className="text-[12.5px]">{c.name}</span>
                  </span>
                  <span className="text-[11px] text-muted">
                    {formatLength(c.width, project.settings.unit, false)}×{formatLength(c.depth, project.settings.unit, false)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )
      })}
      {showCustom && (
        <Section title="Móvel personalizado">
          <Field label="Nome">
            <input className={inputCls} value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} onKeyDown={(e) => e.stopPropagation()} />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Largura">
              <LengthInput meters={custom.w} unit={project.settings.unit} onCommit={(m) => setCustom({ ...custom, w: m })} />
            </Field>
            <Field label="Profund.">
              <LengthInput meters={custom.d} unit={project.settings.unit} onCommit={(m) => setCustom({ ...custom, d: m })} />
            </Field>
            <Field label="Altura">
              <LengthInput meters={custom.h} unit={project.settings.unit} onCommit={(m) => setCustom({ ...custom, h: m })} />
            </Field>
          </div>
          <Button
            variant="accent"
            onClick={() => addCatalogItem(CATALOG.find((c) => c.id === 'movel_personalizado')!, { name: custom.name || 'Móvel personalizado', width: custom.w, depth: custom.d, height: custom.h, source: 'criado_usuario' })}
            data-testid="add-custom"
          >
            <Plus size={14} /> Criar móvel personalizado
          </Button>
        </Section>
      )}
    </div>
  )
}

function MaterialsTab() {
  const project = useProjectStore((s) => s.project)!
  const selection = useUIStore((s) => s.selection)
  const apply = useProjectStore((s) => s.apply)
  const toast = useUIStore((s) => s.toast)
  const target = selection[0]
  const applyMaterial = (materialId: string, cat: MaterialCategory) => {
    if (!target) return toast('Selecione um móvel, parede ou ambiente para aplicar o material.', 'info')
    if (!ensureEditable([target]).length) return
    const f = finishFrom(materialId)
    if (target.type === 'item') {
      apply((p) => {
        const it = p.items.find((i) => i.id === target.id)!
        return updateItem(p, it.id, { finish: { ...it.finish, materialId, color: f.color, gloss: f.gloss, opacity: f.opacity } })
      })
    } else if (target.type === 'room') {
      if (cat !== 'piso' && cat !== 'teto') return toast('Para ambientes, escolha um material de piso ou de teto.', 'info')
      apply((p) => updateRoom(p, target.id, cat === 'piso' ? { floorFinish: f } : { ceilingFinish: f }))
    } else if (target.type === 'wall') {
      if (cat !== 'parede') return toast('Para paredes, escolha um material de parede.', 'info')
      apply((p) => {
        const w = p.walls.find((x) => x.id === target.id)!
        return updateWall(p, w.id, { faces: { left: { ...w.faces.left, finish: f }, right: { ...w.faces.right, finish: f } } })
      })
    } else if (target.type === 'opening') {
      apply((p) => updateOpening(p, target.id, { finish: f }))
    }
    toast('Material aplicado. Ajuste cor, brilho e textura no painel de propriedades.', 'sucesso')
  }
  const cats = Object.keys(MATERIAL_CATEGORY_LABEL) as MaterialCategory[]
  return (
    <div className="p-3">
      <p className="mb-2 text-[11px] text-muted">
        {target ? 'Clique em um material para aplicá-lo ao elemento selecionado.' : 'Selecione um elemento e clique em um material para aplicá-lo.'} Materiais simplificados com textura procedural e cor configurável.
      </p>
      {cats.map((c) => (
        <div key={c} className="mb-3">
          <h4 className="py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">{MATERIAL_CATEGORY_LABEL[c]}</h4>
          <div className="grid grid-cols-2 gap-1">
            {MATERIALS.filter((m) => m.category === c).map((m) => (
              <button key={m.id} onClick={() => applyMaterial(m.id, c)} className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-left text-[12px] hover:border-accent" data-testid={`mat-${m.id}`}>
                <span className="h-4 w-4 shrink-0 rounded border border-border" style={{ background: m.color, opacity: m.opacity < 1 ? 0.6 : 1 }} />
                <span className="truncate">{m.name}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {project && null}
    </div>
  )
}

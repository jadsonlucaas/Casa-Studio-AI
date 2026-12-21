import { useMemo, useState } from 'react'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  CheckCheck,
  Copy,
  Lock,
  LockOpen,
  RotateCw,
  Trash2,
  Eye,
  EyeOff,
} from 'lucide-react'
import { useProjectStore } from '../../store/projectStore'
import { useUIStore } from '../../store/uiStore'
import { deleteSelection, duplicateSelection, ensureEditable, rotateSelection, toggleLockSelection } from '../../store/hooks'
import { BLINDEX_MODES, blindexModeLabel, blindexPatch, hasCenterOpening, supportsBlindex } from '../../domain/blindex'
import { alignItems, isEditable, setWallLength, updateItem, updateOpening, updateRoom, updateWall, removeEntities, type EntityRef } from '../../domain/operations'
import { isConfirmedRoom, resizeRoom, roomRect } from '../../domain/roomResize'
import { MATERIALS, getMaterial, type MaterialCategory } from '../../domain/materials'
import { CATALOG, getCatalogEntry, shapeOf, SOFA_TYPE_LABEL } from '../../domain/catalog'
import { clampNiche, defaultNiche } from '../../domain/niche'
import { addCatalogItem } from './LeftPanel'
import {
  distance,
  itemDistance,
  itemFootprintDepth,
  itemWallClearances,
  itemWorldFootprint,
  polygonArea,
  roomStats,
  wallLength,
  normalizeAngle,
} from '../../domain/geometry'
import { formatArea, formatLength } from '../../domain/units'
import {
  isProvisional,
  type Confirmation,
  type CounterParams,
  type Existence,
  type Finish,
  type Item,
  type Niche,
  type Opening,
  type BlindexMode,
  type Project,
  type Room,
  type SofaParams,
  type Unit,
  type Verification,
  type Wall,
  type WallFace,
} from '../../domain/schema'
import { Badge, Button, ColorInput, Field, LengthInput, NumberInput, Section, Select, TextInput, Toggle, Tip } from '../ui/primitives'
import { finishFrom } from '../../domain/materials'

export function RightPanel({ variant = 'side' }: { variant?: 'side' | 'sheet' }) {
  const project = useProjectStore((s) => s.project)!
  const selection = useUIStore((s) => s.selection)
  const width = useUIStore((s) => s.rightWidth)
  const content = (() => {
    if (!selection.length) return <ProjectInfo project={project} />
    if (selection.length > 1) return <MultiSelection project={project} selection={selection} />
    const r = selection[0]
    if (r.type === 'item') {
      const it = project.items.find((i) => i.id === r.id)
      return it ? <ItemProps key={it.id} item={it} project={project} /> : null
    }
    if (r.type === 'wall') {
      const w = project.walls.find((i) => i.id === r.id)
      return w ? <WallProps key={w.id} wall={w} project={project} /> : null
    }
    if (r.type === 'opening') {
      const o = project.openings.find((i) => i.id === r.id)
      return o ? <OpeningProps key={o.id} opening={o} project={project} /> : null
    }
    if (r.type === 'room') {
      const room = project.rooms.find((i) => i.id === r.id)
      return room ? <RoomProps key={room.id} room={room} project={project} /> : null
    }
    if (r.type === 'measurement') {
      const m = project.measurements.find((i) => i.id === r.id)
      if (!m) return null
      return (
        <Section title="Medição">
          <div className="text-[22px] font-semibold" data-testid="measurement-value">
            {formatLength(distance(m.a, m.b), project.settings.unit)}
          </div>
          <p className="text-muted">
            De ({formatLength(m.a.x, project.settings.unit)}; {formatLength(m.a.y, project.settings.unit)}) até ({formatLength(m.b.x, project.settings.unit)};{' '}
            {formatLength(m.b.y, project.settings.unit)})
          </p>
          <Button variant="outline" className="text-danger" onClick={() => deleteSelection()}>
            <Trash2 size={14} /> Excluir medição
          </Button>
        </Section>
      )
    }
    return null
  })()
  if (variant === 'sheet') {
    return (
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain pb-4" data-testid="right-panel">
        {content}
      </div>
    )
  }
  return (
    <aside className="scroll-thin shrink-0 overflow-y-auto border-l border-border bg-panel" style={{ width }} data-testid="right-panel">
      <div className="sticky top-0 z-10 border-b border-border bg-panel px-3 py-2 text-[13px] font-semibold">Propriedades</div>
      {content}
    </aside>
  )
}

/* ---------- utilidades ---------- */

function useApply(ref: EntityRef) {
  const apply = useProjectStore((s) => s.apply)
  return (fn: (p: Project) => Project, opts?: { allowLocked?: boolean }) => {
    if (!opts?.allowLocked && !ensureEditable([ref]).length) return
    apply(fn)
  }
}

function StatusSection({ e, onChange }: { e: { status: Existence; verification: Verification; source: string; createdAt: string; updatedAt: string }; onChange: (patch: { status?: Existence; verification?: Verification }) => void }) {
  const v = e.verification
  const conf: { value: Confirmation; label: string }[] = [
    { value: 'confirmado', label: 'Confirmada' },
    { value: 'estimado', label: 'Estimada (editável)' },
    { value: 'pendente', label: 'Pendente de confirmação' },
  ]
  return (
    <Section
      title="Situação e origem"
      right={
        <span className="flex gap-1">
          {e.status === 'existente' ? <Badge tone="existing">Existente</Badge> : <Badge tone="planned">Planejado</Badge>}
          {isProvisional(e) && <Badge tone="provisional">Provisório</Badge>}
        </span>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Field label="Categoria">
          <Select<Existence>
            value={e.status}
            options={[
              { value: 'existente', label: 'Existente' },
              { value: 'planejado', label: 'Planejado' },
            ]}
            onChange={(s) => onChange({ status: s })}
            testId="prop-status"
          />
        </Field>
        <Field label="Origem">
          <div className="flex h-8 items-center text-[12px] text-muted">{SOURCE_LABEL[e.source] ?? e.source}</div>
        </Field>
        <Field label="Medidas">
          <Select<Confirmation> value={v.dimensions} options={conf} onChange={(d) => onChange({ verification: { ...v, dimensions: d } })} />
        </Field>
        <Field label="Posição">
          <Select<Confirmation> value={v.position} options={conf} onChange={(d) => onChange({ verification: { ...v, position: d } })} />
        </Field>
      </div>
      {v.pendingFields.length > 0 && (
        <p className="rounded-md bg-provisional/10 px-2 py-1.5 text-[11.5px] text-provisional">
          Pendentes: {v.pendingFields.map((f) => FIELD_LABEL[f] ?? f).join(', ')}
        </p>
      )}
      {v.note && <p className="text-[11.5px] leading-snug text-muted">{v.note}</p>}
      {isProvisional(e) && (
        <Button size="sm" variant="outline" onClick={() => onChange({ verification: { ...v, dimensions: 'confirmado', position: 'confirmado', pendingFields: [] } })} data-testid="confirm-measures">
          <CheckCheck size={13} /> Marcar medidas e posição como confirmadas
        </Button>
      )}
      <p className="text-[11px] text-muted">
        Criado em {new Date(e.createdAt).toLocaleString('pt-BR')} · atualizado em {new Date(e.updatedAt).toLocaleString('pt-BR')}
      </p>
    </Section>
  )
}

const SOURCE_LABEL: Record<string, string> = {
  informado_usuario: 'Informado pelo usuário',
  fotografia: 'Observado nas fotografias',
  estimativa: 'Estimativa',
  biblioteca: 'Biblioteca',
  criado_usuario: 'Criado no editor',
  importado: 'Importado',
}

const FIELD_LABEL: Record<string, string> = {
  width: 'largura',
  depth: 'profundidade',
  height: 'altura',
  thickness: 'espessura',
  elevation: 'elevação',
  offset: 'posição na parede',
}

function FinishEditor({ finish, categories, onChange, disabled, testPrefix }: { finish: Finish; categories: MaterialCategory[]; onChange: (f: Finish) => void; disabled?: boolean; testPrefix?: string }) {
  const opts = MATERIALS.filter((m) => categories.includes(m.category)).map((m) => ({ value: m.id, label: m.name }))
  if (!opts.some((o) => o.value === finish.materialId)) opts.unshift({ value: finish.materialId, label: getMaterial(finish.materialId).name })
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Material">
          <Select
            value={finish.materialId}
            options={opts}
            disabled={disabled}
            testId={testPrefix ? `${testPrefix}-material` : undefined}
            onChange={(id) => {
              const d = finishFrom(id)
              onChange({ ...finish, materialId: id, gloss: d.gloss, opacity: d.opacity })
            }}
          />
        </Field>
        <Field label="Cor">
          <ColorInput value={finish.color} onChange={(c) => onChange({ ...finish, color: c })} disabled={disabled} testId={testPrefix ? `${testPrefix}-color` : undefined} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Brilho (0–1)">
          <NumberInput value={finish.gloss} min={0} max={1} onCommit={(n) => onChange({ ...finish, gloss: n })} disabled={disabled} />
        </Field>
        <Field label="Opacidade (0–1)">
          <NumberInput value={finish.opacity} min={0.05} max={1} onCommit={(n) => onChange({ ...finish, opacity: n })} disabled={disabled} />
        </Field>
        <Field label="Escala da textura">
          <NumberInput value={finish.textureScale} min={0.05} max={20} onCommit={(n) => onChange({ ...finish, textureScale: n })} disabled={disabled} suffix="×" />
        </Field>
        <Field label="Orientação da textura">
          <NumberInput value={finish.textureRotation} onCommit={(n) => onChange({ ...finish, textureRotation: normalizeAngle(n) })} disabled={disabled} suffix="°" />
        </Field>
      </div>
    </div>
  )
}

function CommonFlags({ e, onToggle }: { e: { visible: boolean; locked: boolean }; onToggle: (k: 'visible' | 'locked', v: boolean) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button size="sm" variant="outline" onClick={() => onToggle('visible', !e.visible)} data-testid="prop-visible">
        {e.visible ? <Eye size={13} /> : <EyeOff size={13} />} {e.visible ? 'Visível' : 'Oculto'}
      </Button>
      <Button size="sm" variant={e.locked ? 'accent' : 'outline'} onClick={() => onToggle('locked', !e.locked)} data-testid="prop-lock">
        {e.locked ? <Lock size={13} /> : <LockOpen size={13} />} {e.locked ? 'Bloqueado' : 'Desbloqueado'}
      </Button>
    </div>
  )
}

/* ---------- Projeto (nada selecionado) ---------- */

function ProjectInfo({ project }: { project: Project }) {
  const apply = useProjectStore((s) => s.apply)
  const floor = project.floors[0]
  const pending = useMemo(() => {
    const list: { name: string; text: string }[] = []
    if (floor.ceilingHeightConfirmation !== 'confirmado') list.push({ name: 'Pé-direito', text: `${formatLength(floor.ceilingHeight, project.settings.unit)} (provisório)` })
    for (const e of [...project.walls, ...project.openings, ...project.items]) {
      if (isProvisional(e)) list.push({ name: e.name, text: e.verification.pendingFields.map((f) => FIELD_LABEL[f] ?? f).join(', ') || (e.verification.position !== 'confirmado' ? 'posição' : 'medidas') })
    }
    return list
  }, [project, floor])
  const total = project.rooms.reduce((s, r) => s + polygonArea(r.polygon), 0)
  return (
    <div>
      <Section title="Projeto">
        <Field label="Nome">
          <TextInput value={project.name} onCommit={(name) => name.trim() && apply((p) => ({ ...p, name: name.trim() }))} />
        </Field>
        <Field label="Descrição">
          <textarea
            className="min-h-[60px] w-full rounded-md border border-border bg-panel p-2 text-[12px] outline-none focus:border-accent"
            defaultValue={project.description}
            key={project.id}
            onBlur={(e) => e.target.value !== project.description && apply((p) => ({ ...p, description: e.target.value }))}
            onKeyDown={(e) => e.stopPropagation()}
          />
        </Field>
        <p className="text-[12px] text-muted">
          {project.rooms.length} ambiente(s) · {formatArea(total)} · {project.walls.length} parede(s) · {project.openings.length} abertura(s) · {project.items.length} objeto(s)
        </p>
        {project.layout.parentProjectId && <Badge tone="planned">Alternativa de layout: {project.layout.label}</Badge>}
      </Section>
      <Section title="Pavimento">
        <Field label={`Pé-direito ${floor.ceilingHeightConfirmation !== 'confirmado' ? '(provisório)' : ''}`}>
          <LengthInput
            meters={floor.ceilingHeight}
            unit={project.settings.unit}
            max={10}
            testId="ceiling-height"
            onCommit={(m) =>
              apply((p) => ({
                ...p,
                floors: p.floors.map((f, i) => (i === 0 ? { ...f, ceilingHeight: m } : f)),
                walls: p.walls.map((w) => (Math.abs(w.height - p.floors[0].ceilingHeight) < 1e-6 ? { ...w, height: m } : w)),
              }))
            }
          />
        </Field>
        <Select<Confirmation>
          value={floor.ceilingHeightConfirmation}
          options={[
            { value: 'confirmado', label: 'Pé-direito confirmado' },
            { value: 'estimado', label: 'Pé-direito estimado' },
            { value: 'pendente', label: 'Pé-direito pendente' },
          ]}
          onChange={(c) => apply((p) => ({ ...p, floors: p.floors.map((f, i) => (i === 0 ? { ...f, ceilingHeightConfirmation: c } : f)) }))}
        />
      </Section>
      <Section title="Legenda">
        <div className="flex flex-wrap gap-1">
          <Badge tone="existing">Existente</Badge>
          <Badge tone="planned">Planejado</Badge>
          <Badge tone="provisional">Provisório</Badge>
          <Badge tone="proposal">Proposta</Badge>
        </div>
        <p className="text-[11.5px] text-muted">Na planta: contorno contínuo = existente confirmado; tracejado laranja = provisório; tracejado azul = planejado; pontilhado = objeto elevado (acima do piso).</p>
      </Section>
      <Section title={`Medidas pendentes de confirmação (${pending.length})`}>
        <ul className="flex flex-col gap-1 text-[12px]" data-testid="pending-list">
          {pending.map((p, i) => (
            <li key={i} className="flex justify-between gap-2 border-b border-border/50 pb-1">
              <span className="truncate">{p.name}</span>
              <span className="shrink-0 text-provisional">{p.text}</span>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  )
}

/* ---------- Item ---------- */

function ItemProps({ item, project }: { item: Item; project: Project }) {
  const ref: EntityRef = { type: 'item', id: item.id }
  const run = useApply(ref)
  const u = project.settings.unit
  const editable = isEditable(project, ref)
  const set = (patch: Partial<Item>, allowLocked = false) => run((p) => updateItem(p, item.id, patch), { allowLocked })
  const entry = getCatalogEntry(item.catalogId)
  const clear = itemWallClearances(item, project.walls)
  const area = polygonArea(itemWorldFootprint(item))
  const nearest = useMemo(() => {
    let best: { name: string; d: number } | null = null
    for (const o of project.items) {
      if (o.id === item.id || !o.visible) continue
      const d = itemDistance(item, o)
      if (!best || d < best.d) best = { name: o.name, d }
    }
    return best
  }, [project.items, item])

  return (
    <div data-testid="item-props">
      <Section
        title="Elemento"
        right={
          <span className="flex gap-0.5">
            <Tip label="Girar 90°" shortcut="R">
              <Button size="icon" variant="ghost" onClick={() => rotateSelection(90)} aria-label="Girar 90°" disabled={!editable}>
                <RotateCw size={14} />
              </Button>
            </Tip>
            <Tip label="Duplicar" shortcut="Ctrl+D">
              <Button size="icon" variant="ghost" onClick={() => duplicateSelection()} aria-label="Duplicar" data-testid="prop-duplicate">
                <Copy size={14} />
              </Button>
            </Tip>
            <Tip label="Excluir" shortcut="Del">
              <Button size="icon" variant="ghost" className="text-danger" onClick={() => deleteSelection()} aria-label="Excluir" data-testid="prop-delete" disabled={!editable}>
                <Trash2 size={14} />
              </Button>
            </Tip>
          </span>
        }
      >
        <Field label="Nome">
          <TextInput value={item.name} onCommit={(name) => set({ name })} disabled={!editable} testId="prop-name" />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Categoria">
            <TextInput value={item.category} onCommit={(category) => set({ category })} disabled={!editable} />
          </Field>
          <Field label="Tipo (biblioteca)">
            <div className="flex h-8 items-center truncate text-[12px] text-muted">{entry?.name ?? item.catalogId}</div>
          </Field>
        </div>
        <CommonFlags e={item} onToggle={(k, v) => set({ [k]: v }, true)} />
      </Section>
      <Section title="Dimensões">
        <div className="grid grid-cols-3 gap-2">
          <Field label="Largura">
            <LengthInput meters={item.width} unit={u} onCommit={(m) => set({ width: m })} disabled={!editable} testId="prop-width" />
          </Field>
          <Field label="Profundidade">
            <LengthInput
              meters={item.depth}
              unit={u}
              onCommit={(m) => set({ depth: m, ...(item.sofa ? { sofa: { ...item.sofa, closedDepth: item.sofa.sofaType === 'retratil' ? m : item.sofa.closedDepth } } : {}) })}
              disabled={!editable}
              testId="prop-depth"
            />
          </Field>
          <Field label="Altura">
            <LengthInput meters={item.height} unit={u} onCommit={(m) => set({ height: m })} disabled={!editable} testId="prop-height" />
          </Field>
        </div>
        {(item.sofa || item.counter) && itemFootprintDepth(item) !== item.depth && <p className="text-[11.5px] text-muted">Profundidade total ocupada: {formatLength(itemFootprintDepth(item), u)}</p>}
      </Section>
      <Section title="Posição e rotação">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Posição X">
            <LengthInput meters={item.position.x} unit={u} allowNegative onCommit={(m) => set({ position: { ...item.position, x: m } })} disabled={!editable} testId="prop-x" />
          </Field>
          <Field label="Posição Y">
            <LengthInput meters={item.position.y} unit={u} allowNegative onCommit={(m) => set({ position: { ...item.position, y: m } })} disabled={!editable} testId="prop-y" />
          </Field>
          <Field label="Elevação (base)">
            <LengthInput meters={item.elevation} unit={u} min={0} max={10} onCommit={(m) => set({ elevation: m })} disabled={!editable} testId="prop-elevation" />
          </Field>
          <Field label="Rotação">
            <NumberInput value={item.rotation} suffix="°" onCommit={(n) => set({ rotation: normalizeAngle(n) })} disabled={!editable} testId="prop-rotation" />
          </Field>
        </div>
      </Section>
      {item.sofa && <SofaSection item={item} editable={editable} set={set} unit={u} />}
      {item.cabinetProposal && <CabinetSection item={item} editable={editable} set={set} />}
      {item.catalogId === 'bancada' && <CounterSection item={item} editable={editable} set={set} unit={u} />}
      {shapeOf(item.catalogId) === 'cabinet' && <NicheSection item={item} editable={editable} set={set} unit={u} />}
      <Section title="Material e acabamento">
        <FinishEditor finish={item.finish} categories={['movel', 'parede', 'piso', 'esquadria']} onChange={(f) => set({ finish: f })} disabled={!editable} testPrefix="item" />
        <Field label="Acabamento (descrição)">
          <TextInput value={item.finishLabel} onCommit={(finishLabel) => set({ finishLabel })} disabled={!editable} placeholder="Ex.: tampo amadeirado, estrutura dourada" />
        </Field>
        {item.accentColor !== undefined && (
          <Field label="Cor secundária (estrutura/portas)">
            <ColorInput value={item.accentColor} onChange={(c) => set({ accentColor: c })} disabled={!editable} />
          </Field>
        )}
      </Section>
      <StatusSection e={item} onChange={(patch) => set(patch, true)} />
      <Section title="Informações técnicas">
        <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[12px]" data-testid="item-tech">
          <dt className="text-muted">Área ocupada</dt>
          <dd>{formatArea(area)}</dd>
          {clear.map((c) => (
            <FragmentRow key={c.dir} label={`Até a parede (${{ left: 'esquerda', right: 'direita', up: 'acima', down: 'abaixo' }[c.dir]})`} value={formatLength(c.distance, u)} />
          ))}
          {nearest && <FragmentRow label={`Objeto mais próximo`} value={`${formatLength(nearest.d, u)} (${nearest.name})`} />}
        </dl>
      </Section>
    </div>
  )
}

function FragmentRow({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="truncate" title={value}>
        {value}
      </dd>
    </>
  )
}

function SofaSection({ item, editable, set, unit }: { item: Item; editable: boolean; set: (p: Partial<Item>) => void; unit: Project['settings']['unit'] }) {
  const s = item.sofa!
  const upd = (patch: Partial<SofaParams>) => set({ sofa: { ...s, ...patch } })
  const hasChaise = s.sofaType === 'L' || s.sofaType === 'chaise'
  return (
    <Section title="Simulador de sofá" right={<Badge tone="planned">{SOFA_TYPE_LABEL[s.sofaType]}</Badge>}>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Tipo">
          <Select<SofaParams['sofaType']>
            value={s.sofaType}
            disabled={!editable}
            testId="sofa-type"
            options={Object.entries(SOFA_TYPE_LABEL).map(([value, label]) => ({ value: value as SofaParams['sofaType'], label }))}
            onChange={(t) => {
              const patch: Partial<SofaParams> = { sofaType: t }
              if ((t === 'L' || t === 'chaise') && s.chaiseLength <= item.depth) patch.chaiseLength = Math.max(1.55, item.depth + 0.5)
              if (t === 'retratil') patch.closedDepth = item.depth
              upd(patch)
            }}
          />
        </Field>
        <Field label="Lugares">
          <NumberInput value={s.seats} min={1} max={8} onCommit={(n) => upd({ seats: Math.round(n) })} disabled={!editable} testId="sofa-seats" />
        </Field>
        <Field label="Largura dos braços">
          <LengthInput meters={s.armWidth} unit={unit} min={0} max={0.6} onCommit={(m) => upd({ armWidth: m })} disabled={!editable} />
        </Field>
        <Field label="Tecido">
          <TextInput value={s.fabric} onCommit={(fabric) => upd({ fabric })} disabled={!editable} />
        </Field>
        {hasChaise && (
          <>
            <Field label="Comprimento da chaise">
              <LengthInput meters={s.chaiseLength} unit={unit} max={4} onCommit={(m) => upd({ chaiseLength: m })} disabled={!editable} testId="sofa-chaise" />
            </Field>
            <Field label="Lado da chaise">
              <Select<SofaParams['chaiseSide']>
                value={s.chaiseSide}
                disabled={!editable}
                testId="sofa-side"
                options={[
                  { value: 'esquerda', label: 'Esquerda (de quem senta)' },
                  { value: 'direita', label: 'Direita (de quem senta)' },
                ]}
                onChange={(chaiseSide) => upd({ chaiseSide })}
              />
            </Field>
          </>
        )}
        {s.sofaType === 'retratil' && (
          <>
            <Field label="Profundidade fechado">
              <LengthInput meters={s.closedDepth} unit={unit} onCommit={(m) => set({ depth: m, sofa: { ...s, closedDepth: m } })} disabled={!editable} />
            </Field>
            <Field label="Profundidade aberto">
              <LengthInput meters={s.openDepth} unit={unit} max={4} onCommit={(m) => upd({ openDepth: m })} disabled={!editable} />
            </Field>
          </>
        )}
      </div>
      {s.sofaType === 'retratil' && (
        <div className="flex rounded-md border border-border p-0.5" role="group" aria-label="Configuração do retrátil">
          {(['fechado', 'parcial', 'aberto'] as const).map((st) => (
            <Button key={st} size="sm" variant="ghost" className="flex-1" active={s.retractState === st} onClick={() => upd({ retractState: st })} disabled={!editable} data-testid={`sofa-state-${st}`}>
              {st === 'fechado' ? 'Fechado' : st === 'parcial' ? 'Parcialmente aberto' : 'Totalmente aberto'}
            </Button>
          ))}
        </div>
      )}
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          const target = s.sofaType === 'retratil' ? 'sofa_l' : 'sofa_retratil'
          addCatalogItem(CATALOG.find((c) => c.id === target)!, { name: `${target === 'sofa_l' ? 'Sofá em L' : 'Sofá retrátil'} (comparação)`, position: { x: item.position.x + 0.3, y: item.position.y + 0.3 }, rotation: item.rotation })
        }}
        data-testid="sofa-compare"
      >
        Adicionar {s.sofaType === 'retratil' ? 'sofá em L' : 'sofá retrátil'} para comparação
      </Button>
      <p className="text-[11px] text-muted">Use “Ocultar/Exibir” para alternar entre as opções e confira as distâncias até as paredes nas informações técnicas.</p>
    </Section>
  )
}

function CabinetSection({ item, editable, set }: { item: Item; editable: boolean; set: (p: Partial<Item>) => void }) {
  const c = item.cabinetProposal!
  const upd = (patch: Partial<typeof c>) => set({ cabinetProposal: { ...c, ...patch } })
  return (
    <Section title="Proposta: cristaleira" right={c.enabled ? <Badge tone="proposal">Proposta futura</Badge> : undefined}>
      <Toggle label="Simular transformação em cristaleira" checked={c.enabled} onChange={(b) => upd({ enabled: b })} disabled={!editable} testId="cab-enabled" />
      {c.enabled && (
        <>
          <p className="rounded-md bg-purple-500/10 px-2 py-1 text-[11.5px] text-purple-700 dark:text-purple-300">Simulação de proposta — não representa um elemento existente.</p>
          <Toggle label="Porta de vidro" checked={c.glassDoor} onChange={(b) => upd({ glassDoor: b })} disabled={!editable} />
          <Toggle label="Iluminação LED" checked={c.led} onChange={(b) => upd({ led: b })} disabled={!editable} />
          <Field label="Posicionamento">
            <Select
              value={c.orientation}
              disabled={!editable}
              testId="cab-orientation"
              options={[
                { value: 'vertical', label: 'Vertical' },
                { value: 'horizontal', label: 'Horizontal' },
              ]}
              onChange={(o) => {
                if (o === c.orientation) return
                // Trocar a orientação troca largura e altura do móvel (mesmo volume)
                set({ cabinetProposal: { ...c, orientation: o }, width: item.height, height: item.width })
              }}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Livros">
              <NumberInput value={c.books} min={0} max={60} onCommit={(n) => upd({ books: Math.round(n) })} disabled={!editable} testId="cab-books" />
            </Field>
            <Field label="Taças e copos">
              <NumberInput value={c.glasses} min={0} max={60} onCommit={(n) => upd({ glasses: Math.round(n) })} disabled={!editable} />
            </Field>
          </div>
        </>
      )}
    </Section>
  )
}

/** Nicho (vão aberto) em armários. */
function CounterSection({ item, editable, set, unit }: { item: Item; editable: boolean; set: (p: Partial<Item>) => void; unit: Unit }) {
  const c = item.counter
  const isL = c?.layout === 'L'
  const upd = (patch: Partial<CounterParams>) => c && set({ counter: { ...c, ...patch } })
  return (
    <Section title="Formato da bancada">
      <Field label="Formato">
        <Select<CounterParams['layout']>
          value={isL ? 'L' : 'reta'}
          disabled={!editable}
          testId="counter-layout"
          options={[
            { value: 'reta', label: 'Reta' },
            { value: 'L', label: 'Em L' },
          ]}
          onChange={(layout) => {
            if (layout === 'reta') return set({ counter: undefined })
            set({
              counter: {
                layout: 'L',
                returnLength: c && c.returnLength > item.depth ? c.returnLength : Math.round((item.depth + 1.0) * 100) / 100,
                returnWidth: c?.returnWidth ?? item.depth,
                side: c?.side ?? 'direita',
              },
            })
          }}
        />
      </Field>
      {isL && c && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Comprimento do retorno">
              <LengthInput meters={c.returnLength} unit={unit} min={item.depth + 0.05} max={6} onCommit={(m) => upd({ returnLength: m })} disabled={!editable} testId="counter-return-length" />
            </Field>
            <Field label="Largura do retorno">
              <LengthInput meters={c.returnWidth} unit={unit} min={0.2} max={item.width} onCommit={(m) => upd({ returnWidth: m })} disabled={!editable} testId="counter-return-width" />
            </Field>
            <Field label="Lado do retorno">
              <Select<CounterParams['side']>
                value={c.side}
                disabled={!editable}
                testId="counter-side"
                options={[
                  { value: 'esquerda', label: 'Esquerda' },
                  { value: 'direita', label: 'Direita' },
                ]}
                onChange={(side) => upd({ side })}
              />
            </Field>
          </div>
          <p className="text-[11px] text-muted">
            "Largura" acima é o comprimento do lado principal (encostado no fundo) e "Profundidade" é a profundidade dele. O retorno é medido a partir do fundo, então inclui a profundidade do lado principal. Para mármore ou granito, escolha em "Material e acabamento".
          </p>
        </>
      )}
    </Section>
  )
}

function NicheSection({ item, editable, set, unit }: { item: Item; editable: boolean; set: (p: Partial<Item>) => void; unit: Unit }) {
  const n = item.niche
  const upd = (patch: Partial<Niche>) => n && set({ niche: clampNiche(item, { ...n, ...patch }) })
  return (
    <Section title="Nicho (vão aberto)">
      <Toggle label="Abrir um nicho no armário" checked={!!n} onChange={(b) => set({ niche: b ? defaultNiche(item) : undefined })} disabled={!editable} testId="niche-enabled" />
      {n && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Largura do nicho">
              <LengthInput meters={n.width} unit={unit} min={0.05} max={item.width} onCommit={(m) => upd({ width: m })} disabled={!editable} testId="niche-width" />
            </Field>
            <Field label="Altura do nicho">
              <LengthInput meters={n.height} unit={unit} min={0.05} max={item.height} onCommit={(m) => upd({ height: m })} disabled={!editable} testId="niche-height" />
            </Field>
            <Field label="Distância da esquerda">
              <LengthInput meters={n.left} unit={unit} min={0} max={item.width} onCommit={(m) => upd({ left: m })} disabled={!editable} testId="niche-left" />
            </Field>
            <Field label="Altura da base do nicho">
              <LengthInput meters={n.bottom} unit={unit} min={0} max={item.height} onCommit={(m) => upd({ bottom: m })} disabled={!editable} testId="niche-bottom" />
            </Field>
          </div>
          <p className="text-[11px] text-muted">Medidas a partir do canto inferior esquerdo da frente do armário. O nicho é aberto na frente, com fundo fechado, e as portas se ajustam em volta dele.</p>
        </>
      )}
    </Section>
  )
}

/* ---------- Parede ---------- */

function WallProps({ wall, project }: { wall: Wall; project: Project }) {
  const ref: EntityRef = { type: 'wall', id: wall.id }
  const run = useApply(ref)
  const u = project.settings.unit
  const editable = isEditable(project, ref)
  const set = (patch: Partial<Wall>, allowLocked = false) => run((p) => updateWall(p, wall.id, patch), { allowLocked })
  const faceEditor = (side: 'left' | 'right', label: string) => {
    const f = wall.faces[side]
    const setFace = (nf: WallFace) => set({ faces: { ...wall.faces, [side]: nf } })
    return (
      <Section title={label}>
        <FinishEditor finish={f.finish} categories={['parede']} onChange={(fin) => setFace({ ...f, finish: fin })} disabled={!editable} />
        <Toggle
          label="Revestimento até meia altura (barrado)"
          checked={!!f.wainscot}
          disabled={!editable}
          onChange={(b) => setFace({ ...f, wainscot: b ? { height: 1.2, finish: finishFrom('parede_revestimento_ceramico'), heightConfirmation: 'estimado' } : null })}
        />
        {f.wainscot && (
          <>
            <Field label={`Altura do barrado${f.wainscot.heightConfirmation !== 'confirmado' ? ' (estimada)' : ''}`}>
              <LengthInput meters={f.wainscot.height} unit={u} max={wall.height} onCommit={(m) => setFace({ ...f, wainscot: { ...f.wainscot!, height: m } })} disabled={!editable} />
            </Field>
            <FinishEditor finish={f.wainscot.finish} categories={['parede']} onChange={(fin) => setFace({ ...f, wainscot: { ...f.wainscot!, finish: fin } })} disabled={!editable} />
          </>
        )}
      </Section>
    )
  }
  return (
    <div data-testid="wall-props">
      <Section
        title="Parede"
        right={
          <span className="flex gap-0.5">
            <Button size="icon" variant="ghost" onClick={() => duplicateSelection()} aria-label="Duplicar" disabled={!editable}>
              <Copy size={14} />
            </Button>
            <Button size="icon" variant="ghost" className="text-danger" onClick={() => deleteSelection()} aria-label="Excluir" disabled={!editable}>
              <Trash2 size={14} />
            </Button>
          </span>
        }
      >
        {project.settings.structureLocked && <p className="rounded-md bg-provisional/10 px-2 py-1 text-[11.5px] text-provisional">Estrutura bloqueada — desbloqueie na barra inferior para editar.</p>}
        <Field label="Nome">
          <TextInput value={wall.name} onCommit={(name) => set({ name })} disabled={!editable} />
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Comprimento">
            <LengthInput meters={wallLength(wall)} unit={u} onCommit={(m) => run((p) => setWallLength(p, wall.id, m))} disabled={!editable} testId="wall-length" />
          </Field>
          <Field label="Espessura">
            <LengthInput meters={wall.thickness} unit={u} max={1} onCommit={(m) => set({ thickness: m })} disabled={!editable} testId="wall-thickness" />
          </Field>
          <Field label="Altura">
            <LengthInput meters={wall.height} unit={u} max={10} onCommit={(m) => set({ height: m })} disabled={!editable} testId="wall-height" />
          </Field>
        </div>
        <Toggle label="Divisória (parede leve)" checked={wall.partition} onChange={(b) => set({ partition: b })} disabled={!editable} />
        <CommonFlags e={wall} onToggle={(k, v) => set({ [k]: v }, true)} />
        <p className="text-[11px] text-muted">Comprimento medido no eixo da parede. Ao alterar a espessura, a parede cresce igualmente para os dois lados do eixo.</p>
      </Section>
      {faceEditor('left', 'Face esquerda (sentido início→fim)')}
      {faceEditor('right', 'Face direita (sentido início→fim)')}
      <StatusSection e={wall} onChange={(patch) => set(patch, true)} />
    </div>
  )
}

/* ---------- Abertura ---------- */

function OpeningProps({ opening, project }: { opening: Opening; project: Project }) {
  const ref: EntityRef = { type: 'opening', id: opening.id }
  const run = useApply(ref)
  const u = project.settings.unit
  const editable = isEditable(project, ref)
  const wall = project.walls.find((w) => w.id === opening.wallId)
  const L = wall ? wallLength(wall) : 10
  const set = (patch: Partial<Opening>, allowLocked = false) => run((p) => updateOpening(p, opening.id, patch), { allowLocked })
  const kinds = { door: 'Porta', window: 'Janela', opening: 'Abertura / passagem' }
  return (
    <div data-testid="opening-props">
      <Section
        title={kinds[opening.kind]}
        right={
          <Button size="icon" variant="ghost" className="text-danger" onClick={() => deleteSelection()} aria-label="Excluir" disabled={!editable}>
            <Trash2 size={14} />
          </Button>
        }
      >
        <Field label="Nome">
          <TextInput value={opening.name} onCommit={(name) => set({ name })} disabled={!editable} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Largura">
            <LengthInput meters={opening.width} unit={u} max={L} onCommit={(m) => set({ width: m, offset: Math.min(Math.max(opening.offset, m / 2), L - m / 2) })} disabled={!editable} testId="opening-width" />
          </Field>
          <Field label="Altura">
            <LengthInput meters={opening.height} unit={u} max={wall?.height ?? 5} onCommit={(m) => set({ height: m })} disabled={!editable} />
          </Field>
          <Field label="Peitoril">
            <LengthInput meters={opening.sillHeight} unit={u} min={0} max={wall?.height ?? 5} onCommit={(m) => set({ sillHeight: m })} disabled={!editable} />
          </Field>
          <Field label="Centro a partir do início da parede">
            <LengthInput meters={opening.offset} unit={u} min={opening.width / 2} max={L - opening.width / 2} onCommit={(m) => set({ offset: m })} disabled={!editable} />
          </Field>
        </div>
        {opening.kind === 'door' && opening.blindex && opening.blindex !== 'fixo' && (
          <Toggle
            label="Abertura no meio"
            checked={hasCenterOpening(opening, opening.blindex, opening.width)}
            onChange={(centerOpening) => set({ centerOpening })}
            disabled={!editable}
            testId="opening-center"
          />
        )}
        {opening.kind === 'door' && (!opening.blindex || (opening.blindex === 'abrir' && !hasCenterOpening(opening, 'abrir', opening.width))) && (
          <div className="grid grid-cols-2 gap-2">
            <Field label="Dobradiça">
              <Select
                value={opening.hinge}
                disabled={!editable}
                options={[
                  { value: 'start', label: 'Lado inicial' },
                  { value: 'end', label: 'Lado final' },
                ]}
                onChange={(hinge) => set({ hinge })}
              />
            </Field>
            <Field label="Abre para">
              <Select
                value={opening.swing}
                disabled={!editable}
                options={[
                  { value: 'left', label: 'Lado esquerdo' },
                  { value: 'right', label: 'Lado direito' },
                ]}
                onChange={(swing) => set({ swing })}
              />
            </Field>
          </div>
        )}
        {supportsBlindex(opening.kind) && (
          <Field label="Blindex (vidro temperado)">
            <Select
              value={opening.blindex ?? 'nao'}
              disabled={!editable}
              testId="opening-blindex"
              options={[
                { value: 'nao', label: 'Não (esquadria comum)' },
                ...BLINDEX_MODES.map((m) => ({ value: m, label: blindexModeLabel(opening.kind, m) })),
              ]}
              onChange={(v) => set(blindexPatch(opening, v === 'nao' ? null : (v as BlindexMode)))}
            />
          </Field>
        )}
        <CommonFlags e={opening} onToggle={(k, v) => set({ [k]: v }, true)} />
      </Section>
      <Section title={opening.blindex ? 'Vidro' : 'Material'}>
        <FinishEditor finish={opening.finish} categories={['esquadria', 'movel']} onChange={(f) => set({ finish: f })} disabled={!editable} />
      </Section>
      <StatusSection e={opening} onChange={(patch) => set(patch, true)} />
    </div>
  )
}

/* ---------- Ambiente ---------- */

function RoomProps({ room, project }: { room: Room; project: Project }) {
  const ref: EntityRef = { type: 'room', id: room.id }
  const run = useApply(ref)
  const editable = isEditable(project, ref)
  const set = (patch: Partial<Room>, allowLocked = false) => run((p) => updateRoom(p, room.id, patch), { allowLocked })
  const st = roomStats(room, project.items)
  const u = project.settings.unit
  const photos = project.referenceImages.filter((i) => i.roomId === room.id)
  return (
    <div data-testid="room-props">
      <Section
        title="Ambiente"
        right={
          <Button size="icon" variant="ghost" className="text-danger" onClick={() => deleteSelection()} aria-label="Excluir" disabled={!editable}>
            <Trash2 size={14} />
          </Button>
        }
      >
        <Field label="Nome">
          <TextInput value={room.name} onCommit={(name) => set({ name })} disabled={!editable} />
        </Field>
        <dl className="grid grid-cols-2 gap-x-2 gap-y-1 text-[12.5px]" data-testid="room-stats">
          <FragmentRow label="Área" value={formatArea(st.area)} />
          <FragmentRow label="Perímetro" value={formatLength(st.perimeter, u)} />
          <FragmentRow label="Área ocupada (piso)" value={formatArea(st.occupied)} />
          <FragmentRow label="Área livre" value={formatArea(st.free)} />
        </dl>
        <p className="text-[11px] text-muted">A área ocupada é a união das projeções dos objetos apoiados no piso (sobreposições não são contadas duas vezes).</p>
        <CommonFlags e={room} onToggle={(k, v) => set({ [k]: v }, true)} />
      </Section>
      <RoomSizeSection room={room} project={project} />
      <Section title="Piso">
        <FinishEditor finish={room.floorFinish} categories={['piso']} onChange={(f) => set({ floorFinish: f })} disabled={!editable} testPrefix="floor" />
      </Section>
      <Section title="Teto">
        <FinishEditor finish={room.ceilingFinish} categories={['teto']} onChange={(f) => set({ ceilingFinish: f })} disabled={!editable} />
      </Section>
      <Section title="Observações de acabamento">
        <textarea
          className="min-h-[60px] w-full rounded-md border border-border bg-panel p-2 text-[12px] outline-none focus:border-accent"
          defaultValue={room.notes}
          key={room.id}
          disabled={!editable}
          onBlur={(e) => e.target.value !== room.notes && set({ notes: e.target.value })}
          onKeyDown={(e) => e.stopPropagation()}
        />
      </Section>
      <StatusSection e={room} onChange={(patch) => set(patch, true)} />
      <Section title={`Fotografias deste ambiente (${photos.length})`}>
        {photos.map((p) => (
          <Button key={p.id} size="sm" variant="ghost" className="justify-start" onClick={() => useUIStore.getState().setPhotoCompareId(p.id)}>
            {p.name}
          </Button>
        ))}
        {!photos.length && <p className="text-[12px] text-muted">Nenhuma fotografia associada.</p>}
      </Section>
    </div>
  )
}

/** Tamanho do cômodo (medidas internas): muda o cômodo e leva junto as paredes que o cercam. */
function RoomSizeSection({ room, project }: { room: Room; project: Project }) {
  const apply = useProjectStore((s) => s.apply)
  const rect = roomRect(room)
  const u = project.settings.unit
  const confirmed = isConfirmedRoom(room)
  const editable = isEditable(project, { type: 'room', id: room.id }) && !project.settings.structureLocked
  const [withWalls, setWithWalls] = useState(true)
  const commit = (size: { width?: number; depth?: number }) => {
    const ui = useUIStore.getState()
    const r = resizeRoom(project, room.id, size, undefined, { withWalls })
    if (!r.ok) return ui.toast(r.reason, 'erro')
    if (!r.moved.length) return
    apply(() => r.project)
    const lados = r.moved.map((m) => `da ${m}`).join(' e ')
    ui.toast(
      withWalls
        ? `Tamanho alterado: a parede ${lados} foi movida (com portas e janelas). Para voltar, use Desfazer (Ctrl+Z).`
        : `Tamanho alterado só no desenho do cômodo (lado: ${r.moved.join(' e ')}). As paredes não mudaram. Para voltar, use Desfazer (Ctrl+Z).`,
      'sucesso',
    )
  }
  return (
    <Section title="Tamanho do cômodo (medidas internas)">
      {!rect ? (
        <p className="text-[12px] text-muted">O tamanho só pode ser definido em cômodos retangulares.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Largura (←→)">
              <LengthInput meters={rect.width} unit={u} min={0.3} max={50} onCommit={(m) => commit({ width: m })} disabled={!editable || confirmed} testId="room-width" />
            </Field>
            <Field label="Comprimento (↑↓)">
              <LengthInput meters={rect.depth} unit={u} min={0.3} max={50} onCommit={(m) => commit({ depth: m })} disabled={!editable || confirmed} testId="room-depth" />
            </Field>
          </div>
          <Toggle label="Levar as paredes junto" checked={withWalls} onChange={setWithWalls} disabled={!editable || confirmed} testId="room-size-walls" />
          <p className="text-[11px] text-muted" data-testid="room-size-help">
            {confirmed
              ? 'Medidas confirmadas: não são alteradas aqui.'
              : !editable
                ? 'Cômodo ou estrutura bloqueados.'
                : withWalls
                  ? 'Move a parede da direita (ou de baixo) e leva junto as paredes encostadas e o cômodo vizinho. Paredes bloqueadas ou da casa com medidas confirmadas não se movem: nesse caso o lado oposto é que se move.'
                  : 'Muda só o desenho do cômodo (piso e área). As paredes ficam onde estão.'}
            {!rect.exact && !confirmed && editable && ' O desenho está um pouco fora de esquadro: as medidas mostradas são a média de cada lado, e ao alterar ele vira um retângulo exato.'}
          </p>
        </>
      )}
    </Section>
  )
}

/* ---------- Seleção múltipla ---------- */

function MultiSelection({ project, selection }: { project: Project; selection: EntityRef[] }) {
  const apply = useProjectStore((s) => s.apply)
  const itemIds = selection.filter((s) => s.type === 'item').map((s) => s.id)
  const items = project.items.filter((i) => itemIds.includes(i.id))
  const u = project.settings.unit
  const align = (m: Parameters<typeof alignItems>[2]) => apply((p) => alignItems(p, itemIds, m))
  return (
    <div>
      <Section title={`${selection.length} elementos selecionados`}>
        {items.length === 2 && (
          <p className="text-[13px]" data-testid="pair-distance">
            Distância entre “{items[0].name}” e “{items[1].name}”: <strong>{formatLength(itemDistance(items[0], items[1]), u)}</strong>
          </p>
        )}
        <div className="grid grid-cols-3 gap-2">
          <Button size="sm" variant="outline" onClick={() => duplicateSelection()}>
            <Copy size={13} /> Duplicar
          </Button>
          <Button size="sm" variant="outline" onClick={() => toggleLockSelection()}>
            <Lock size={13} /> Bloquear
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-danger"
            onClick={() => {
              const ok = ensureEditable(selection)
              if (ok.length) apply((p) => removeEntities(p, ok))
              useUIStore.getState().clearSelection()
            }}
          >
            <Trash2 size={13} /> Excluir
          </Button>
        </div>
      </Section>
      {items.length >= 2 && (
        <Section title="Alinhar (referência: primeiro selecionado)">
          <div className="grid grid-cols-6 gap-1">
            <IconAlign label="Alinhar à esquerda" icon={<AlignStartVertical size={15} />} onClick={() => align('left')} />
            <IconAlign label="Centralizar horizontalmente" icon={<AlignCenterVertical size={15} />} onClick={() => align('centerX')} />
            <IconAlign label="Alinhar à direita" icon={<AlignEndVertical size={15} />} onClick={() => align('right')} />
            <IconAlign label="Alinhar ao topo" icon={<AlignStartHorizontal size={15} />} onClick={() => align('top')} />
            <IconAlign label="Centralizar verticalmente" icon={<AlignCenterHorizontal size={15} />} onClick={() => align('centerY')} />
            <IconAlign label="Alinhar à base" icon={<AlignEndHorizontal size={15} />} onClick={() => align('bottom')} />
          </div>
        </Section>
      )}
    </div>
  )
}

function IconAlign({ label, icon, onClick }: { label: string; icon: React.ReactNode; onClick: () => void }) {
  return (
    <Tip label={label}>
      <Button size="icon" variant="outline" aria-label={label} onClick={onClick}>
        {icon}
      </Button>
    </Tip>
  )
}

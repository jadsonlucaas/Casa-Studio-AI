import { useMemo } from 'react'
import { Grid2x2Check, Grid3x3, Lock, LockOpen, Magnet, ZoomIn } from 'lucide-react'
import { useProjectStore } from '../store/projectStore'
import { useUIStore } from '../store/uiStore'
import { formatArea, formatLength } from '../domain/units'
import { Button, Tip, cn } from './ui/primitives'
import { itemWorldFootprint, roomStats, unionArea, polygonArea } from '../domain/geometry'
import type { Unit } from '../domain/schema'
import { PIXELS_PER_METER } from './editor2d/constants'
import { alignHouseNow } from '../store/projectActions'

export function StatusBar() {
  const project = useProjectStore((s) => s.project)
  const saveState = useProjectStore((s) => s.saveState)
  const lastSavedAt = useProjectStore((s) => s.lastSavedAt)
  const saveError = useProjectStore((s) => s.saveError)
  const apply = useProjectStore((s) => s.apply)
  const zoom = useUIStore((s) => s.zoom)
  const cursor = useUIStore((s) => s.cursor)
  const selection = useUIStore((s) => s.selection)

  const selInfo = useMemo(() => {
    if (!project || !selection.length) return null
    const rooms = selection.filter((s) => s.type === 'room').map((s) => project.rooms.find((r) => r.id === s.id)).filter(Boolean)
    if (rooms.length === 1) {
      const st = roomStats(rooms[0]!, project.items)
      return `Ambiente: ${formatArea(st.area)} · ocupada ${formatArea(st.occupied)} · livre ${formatArea(st.free)}`
    }
    const items = selection.filter((s) => s.type === 'item').map((s) => project.items.find((i) => i.id === s.id)).filter((i) => !!i)
    if (items.length) {
      const a = unionArea(items.map((i) => itemWorldFootprint(i!)))
      return `${items.length} objeto(s) · área ocupada ${formatArea(a)}`
    }
    return `${selection.length} elemento(s) selecionado(s)`
  }, [project, selection])

  if (!project) return null
  const s = project.settings
  const set = (patch: Partial<typeof s>) => apply((p) => ({ ...p, settings: { ...p.settings, ...patch } }))
  const totalArea = project.rooms.reduce((acc, r) => acc + polygonArea(r.polygon), 0)
  // Escala aproximada considerando 96 dpi (1 px ≈ 0,2646 mm)
  const scaleDen = Math.round(1000 / (PIXELS_PER_METER * zoom * 0.2646))

  const saveLabel =
    saveState === 'salvo'
      ? `Salvo localmente${lastSavedAt ? ' às ' + new Date(lastSavedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''}`
      : saveState === 'salvando'
        ? 'Salvando…'
        : saveState === 'pendente'
          ? 'Alterações pendentes…'
          : `Erro ao salvar — nova tentativa automática${saveError ? ` (${saveError})` : ''}`

  return (
    <footer className="flex h-8 shrink-0 items-center gap-3 border-t border-border bg-panel px-3 text-[12px] text-muted" data-testid="statusbar">
      <span className="flex items-center gap-1" data-testid="status-zoom">
        <ZoomIn size={13} /> {Math.round(zoom * 100)}%
      </span>
      <Tip label="Escala aproximada na tela (96 dpi)" side="top">
        <span>1:{scaleDen}</span>
      </Tip>
      <label className="flex items-center gap-1">
        Unidade
        <select
          data-testid="unit-select"
          className="h-6 rounded border border-border bg-panel px-1 text-[12px] text-fg"
          value={s.unit}
          onChange={(e) => set({ unit: e.target.value as Unit })}
        >
          <option value="m">metros</option>
          <option value="cm">centímetros</option>
          <option value="mm">milímetros</option>
        </select>
      </label>
      <span className="min-w-[160px] font-mono" data-testid="status-cursor">
        {cursor ? `X ${formatLength(cursor.x, s.unit)}  Y ${formatLength(cursor.y, s.unit)}` : 'X —  Y —'}
      </span>
      <Tip label="Grade de referência" shortcut="G" side="top">
        <Button size="sm" variant="ghost" active={s.showGrid} onClick={() => set({ showGrid: !s.showGrid })} data-testid="toggle-grid">
          <Grid3x3 size={13} /> Grade {formatLength(s.gridSize, s.unit)}
        </Button>
      </Tip>
      <Tip label="Encaixe automático (grade, paredes e alinhamentos)" shortcut="S" side="top">
        <Button size="sm" variant="ghost" active={s.snap} onClick={() => set({ snap: !s.snap })} data-testid="toggle-snap">
          <Magnet size={13} /> Encaixe
        </Button>
      </Tip>
      <Tip label="Bloquear paredes, aberturas e ambientes contra alterações acidentais" side="top">
        <Button
          size="sm"
          variant="ghost"
          active={s.structureLocked}
          onClick={() => set({ structureLocked: !s.structureLocked })}
          data-testid="toggle-structure-lock"
          className={cn(s.structureLocked && 'text-provisional')}
        >
          {s.structureLocked ? <Lock size={13} /> : <LockOpen size={13} />} Estrutura {s.structureLocked ? 'bloqueada' : 'livre'}
        </Button>
      </Tip>
      <Tip label="Alinhar a casa toda: endireita e encaixa paredes, encosta portas e janelas no canto e endireita móveis tortos. As medidas confirmadas não mudam." side="top">
        <Button size="sm" variant="outline" disabled={s.structureLocked} onClick={alignHouseNow} data-testid="align-house-all">
          <Grid2x2Check size={13} /> Alinhar casa
        </Button>
      </Tip>
      <div className="flex-1" />
      <span data-testid="status-selection">{selInfo ?? `Área total dos ambientes: ${formatArea(totalArea)}`}</span>
      <span
        data-testid="save-status"
        className={cn('rounded px-2 py-0.5', saveState === 'salvo' && 'text-existing', saveState === 'erro' && 'bg-danger/10 text-danger', saveState === 'pendente' && 'text-provisional')}
      >
        {saveLabel}
      </span>
    </footer>
  )
}

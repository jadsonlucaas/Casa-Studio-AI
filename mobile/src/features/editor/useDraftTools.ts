import { distance, polygonArea } from '@shared/domain/geometry'
import { makeRoom, makeWall, nowIso, uid } from '@shared/domain/factory'
import { addMeasurement, addRoom, addWall } from '@shared/domain/operations'
import type { Point, Project } from '@shared/domain/schema'
import { snapPoint } from '@shared/domain/snapping'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { haptic } from './selectionActions'

/** Pontos de encaixe: extremidades de paredes e vértices de ambientes. */
export function anchorsOf(p: Project): Point[] {
  return [...p.walls.flatMap((w) => [w.start, w.end]), ...p.rooms.flatMap((r) => r.polygon)]
}

export function snapToolPoint(p: Project, raw: Point, from: Point | null, tolMeters: number): Point {
  return snapPoint(raw, { anchors: anchorsOf(p), from, grid: p.settings.gridSize, enabled: p.settings.snap, tolerance: tolMeters })
}

/**
 * Toque com as ferramentas de desenho (adaptação do clique do mouse):
 * parede = toques sucessivos em sequência; ambiente = vértices e toque no primeiro ponto para fechar;
 * medição = dois toques.
 */
export function handleToolTap(raw: Point, tolMeters: number) {
  const ui = useUIStore.getState()
  const p = useProjectStore.getState().project
  if (!p) return
  const last = ui.draft.length ? ui.draft[ui.draft.length - 1] : null
  const pt = snapToolPoint(p, raw, last, tolMeters)
  const floorId = p.floors[0].id

  if (ui.tool === 'wall') {
    if (p.settings.structureLocked) {
      ui.toast('A estrutura está bloqueada. Desbloqueie em Projeto › Planta.', 'info')
      return
    }
    if (!last) {
      ui.setDraft([pt])
      return
    }
    if (distance(last, pt) < 0.05) return
    const wall = makeWall({
      floorId,
      start: last,
      end: pt,
      thickness: p.settings.defaultWallThickness,
      height: p.settings.defaultWallHeight,
      status: 'planejado',
    })
    useProjectStore.getState().apply((proj) => addWall(proj, wall))
    ui.setDraft([pt])
    haptic()
    return
  }

  if (ui.tool === 'room') {
    if (p.settings.structureLocked) {
      ui.toast('A estrutura está bloqueada. Desbloqueie em Projeto › Planta.', 'info')
      return
    }
    if (ui.draft.length >= 3 && distance(ui.draft[0], pt) < tolMeters) {
      finishRoom()
      return
    }
    if (last && distance(last, pt) < 0.05) return
    ui.setDraft([...ui.draft, pt])
    haptic()
    return
  }

  if (ui.tool === 'measure') {
    if (!last) {
      ui.setDraft([pt])
      return
    }
    const m = {
      id: uid('meas'),
      type: 'measurement' as const,
      name: `Medição ${p.measurements.length + 1}`,
      a: last,
      b: pt,
      createdAt: nowIso(),
    }
    useProjectStore.getState().apply((proj) => addMeasurement(proj, m))
    ui.setDraft([])
    ui.select({ type: 'measurement', id: m.id })
    haptic('success')
  }
}

/** Fecha o ambiente desenhado (mínimo de 3 vértices e área maior que zero). */
export function finishRoom(): boolean {
  const ui = useUIStore.getState()
  const p = useProjectStore.getState().project
  if (!p) return false
  if (ui.draft.length < 3 || polygonArea(ui.draft) < 0.05) {
    ui.toast('Toque em pelo menos três pontos para formar o ambiente.', 'info')
    return false
  }
  const room = makeRoom({ floorId: p.floors[0].id, name: `Ambiente ${p.rooms.length + 1}`, polygon: ui.draft, status: 'planejado' })
  useProjectStore.getState().apply((proj) => addRoom(proj, room))
  ui.setDraft([])
  ui.setTool('select')
  ui.select({ type: 'room', id: room.id })
  haptic('success')
  return true
}

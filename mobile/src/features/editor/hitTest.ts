import { itemWorldFootprint, openingSpans, pointInPolygon, pointToSegmentDistance, wallDir, wallPolygon } from '@shared/domain/geometry'
import type { EntityRef } from '@shared/domain/operations'
import type { Point, Project } from '@shared/domain/schema'

/**
 * Seleção por toque. `tol` é a tolerância em metros (dedo ≈ 22 px convertidos pela escala).
 * Prioridade: aberturas › itens (do mais recente ao mais antigo, os elevados por último) › paredes › medições › ambientes.
 */
export function hitTest(p: Project, pt: Point, tol: number): EntityRef | null {
  // Aberturas: retângulo do vão ampliado pela tolerância
  for (const w of p.walls) {
    if (!w.visible) continue
    const d = wallDir(w)
    for (const s of openingSpans(w, p.openings)) {
      const a = { x: w.start.x + d.x * s.u0, y: w.start.y + d.y * s.u0 }
      const b = { x: w.start.x + d.x * s.u1, y: w.start.y + d.y * s.u1 }
      if (pointToSegmentDistance(pt, a, b) <= w.thickness / 2 + tol * 0.6) return { type: 'opening', id: s.opening.id }
    }
  }
  // Itens: os do piso têm prioridade sobre os elevados (armários superiores, luminárias)
  const items = [...p.items].filter((i) => i.visible).reverse()
  const ordered = [...items.filter((i) => i.elevation < 0.3), ...items.filter((i) => i.elevation >= 0.3)]
  for (const it of ordered) {
    if (pointInPolygon(pt, itemWorldFootprint(it))) return { type: 'item', id: it.id }
  }
  for (const it of ordered) {
    const fp = itemWorldFootprint(it)
    for (let i = 0; i < fp.length; i++)
      if (pointToSegmentDistance(pt, fp[i], fp[(i + 1) % fp.length]) <= tol * 0.5) return { type: 'item', id: it.id }
  }
  for (const w of [...p.walls].reverse()) {
    if (!w.visible) continue
    if (pointInPolygon(pt, wallPolygon(w)) || pointToSegmentDistance(pt, w.start, w.end) <= w.thickness / 2 + tol * 0.5)
      return { type: 'wall', id: w.id }
  }
  for (const m of p.measurements) if (pointToSegmentDistance(pt, m.a, m.b) <= tol * 0.6) return { type: 'measurement', id: m.id }
  for (const r of [...p.rooms].reverse()) if (r.visible && pointInPolygon(pt, r.polygon)) return { type: 'room', id: r.id }
  return null
}

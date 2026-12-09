import { itemWorldBounds, snapValue, wallPolygon, distance } from './geometry'
import type { Item, Point, Wall } from './schema'

export interface Guide {
  orientation: 'v' | 'h'
  /** coordenada fixa (x para 'v', y para 'h') */
  at: number
  from: number
  to: number
}

interface Bounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** Linhas de referência: faces das paredes alinhadas aos eixos. */
function wallLines(walls: Wall[]) {
  const v: { x: number; y0: number; y1: number }[] = []
  const h: { y: number; x0: number; x1: number }[] = []
  for (const w of walls) {
    if (!w.visible) continue
    const poly = wallPolygon(w)
    for (let i = 0; i < 4; i++) {
      const a = poly[i]
      const b = poly[(i + 1) % 4]
      if (Math.abs(a.x - b.x) < 1e-6) v.push({ x: a.x, y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) })
      else if (Math.abs(a.y - b.y) < 1e-6) h.push({ y: a.y, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x) })
    }
  }
  return { v, h }
}

/**
 * Calcula a posição com encaixe automático para um item sendo arrastado:
 * 1) encaixe na grade (centro); 2) encaixe das bordas nas faces das paredes;
 * 3) alinhamento com bordas/centros de outros itens (gera linhas auxiliares).
 */
export function snapItemPosition(
  item: Item,
  proposed: Point,
  ctx: { walls: Wall[]; others: Item[]; grid: number; enabled: boolean; tolerance: number },
): { position: Point; guides: Guide[] } {
  if (!ctx.enabled) return { position: proposed, guides: [] }
  let pos = { x: snapValue(proposed.x, ctx.grid), y: snapValue(proposed.y, ctx.grid) }
  const b0 = itemWorldBounds({ ...item, position: pos })
  const tol = ctx.tolerance
  const guides: Guide[] = []
  let dx: number | null = null
  let dy: number | null = null

  const { v, h } = wallLines(ctx.walls)
  // Usa a posição proposta (não a da grade) para medir a proximidade com paredes
  const bp = itemWorldBounds({ ...item, position: proposed })
  for (const l of v) {
    if (bp.maxY < l.y0 || bp.minY > l.y1) continue
    for (const edge of [bp.minX, bp.maxX]) {
      const d = l.x - edge
      if (Math.abs(d) < tol && (dx === null || Math.abs(d) < Math.abs(dx))) dx = d + (proposed.x - pos.x)
    }
  }
  for (const l of h) {
    if (bp.maxX < l.x0 || bp.minX > l.x1) continue
    for (const edge of [bp.minY, bp.maxY]) {
      const d = l.y - edge
      if (Math.abs(d) < tol && (dy === null || Math.abs(d) < Math.abs(dy))) dy = d + (proposed.y - pos.y)
    }
  }

  // Alinhamento com outros itens
  const keysX = (b: Bounds) => [b.minX, (b.minX + b.maxX) / 2, b.maxX]
  const keysY = (b: Bounds) => [b.minY, (b.minY + b.maxY) / 2, b.maxY]
  let gx: Guide | null = null
  let gy: Guide | null = null
  if (dx === null || dy === null) {
    for (const o of ctx.others) {
      if (!o.visible) continue
      const ob = itemWorldBounds(o)
      if (dx === null) {
        for (const a of keysX(b0))
          for (const k of keysX(ob)) {
            const d = k - a
            if (Math.abs(d) < tol / 2 && (gx === null || Math.abs(d) < Math.abs(dx ?? Infinity))) {
              dx = d
              gx = { orientation: 'v', at: k, from: Math.min(ob.minY, b0.minY), to: Math.max(ob.maxY, b0.maxY) }
            }
          }
      }
      if (dy === null) {
        for (const a of keysY(b0))
          for (const k of keysY(ob)) {
            const d = k - a
            if (Math.abs(d) < tol / 2 && (gy === null || Math.abs(d) < Math.abs(dy ?? Infinity))) {
              dy = d
              gy = { orientation: 'h', at: k, from: Math.min(ob.minX, b0.minX), to: Math.max(ob.maxX, b0.maxX) }
            }
          }
      }
    }
  }
  if (dx !== null) pos = { ...pos, x: pos.x + dx }
  if (dy !== null) pos = { ...pos, y: pos.y + dy }
  if (gx) guides.push(gx)
  if (gy) guides.push(gy)
  return { position: { x: Math.round(pos.x * 10000) / 10000, y: Math.round(pos.y * 10000) / 10000 }, guides }
}

/** Encaixe de ponto (paredes/ambientes/medição): extremidades existentes > ortogonalidade > grade. */
export function snapPoint(p: Point, ctx: { anchors: Point[]; from?: Point | null; grid: number; enabled: boolean; tolerance: number }): Point {
  if (!ctx.enabled) return p
  for (const a of ctx.anchors) if (distance(a, p) < ctx.tolerance) return a
  let q = { x: snapValue(p.x, ctx.grid), y: snapValue(p.y, ctx.grid) }
  if (ctx.from) {
    const dx = Math.abs(q.x - ctx.from.x)
    const dy = Math.abs(q.y - ctx.from.y)
    if (dy < ctx.tolerance && dx > dy) q = { ...q, y: ctx.from.y }
    else if (dx < ctx.tolerance && dy > dx) q = { ...q, x: ctx.from.x }
  }
  return q
}

import type { Point, Project } from '@shared/domain/schema'
import { itemWorldBounds, wallPolygon } from '@shared/domain/geometry'

/**
 * Viewport da planta: `scale` em pixels por metro e deslocamento em pixels.
 * O zoom altera apenas a visualização, nunca as dimensões reais (como na web).
 */
export interface Viewport {
  scale: number
  tx: number
  ty: number
}

export const MIN_SCALE = 12
export const MAX_SCALE = 900

export const worldToScreen = (v: Viewport, p: Point): Point => ({ x: p.x * v.scale + v.tx, y: p.y * v.scale + v.ty })
export const screenToWorld = (v: Viewport, p: Point): Point => ({ x: (p.x - v.tx) / v.scale, y: (p.y - v.ty) / v.scale })

export const clampScale = (s: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s))

/** Zoom mantendo fixo o ponto da tela sob os dedos (foco da pinça). */
export function zoomAt(v: Viewport, focal: Point, factor: number): Viewport {
  const scale = clampScale(v.scale * factor)
  const k = scale / v.scale
  return { scale, tx: focal.x - (focal.x - v.tx) * k, ty: focal.y - (focal.y - v.ty) * k }
}

export interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

/** Limites de tudo que está visível no projeto (paredes, ambientes, itens). */
export function projectBounds(p: Project): Bounds | null {
  const xs: number[] = []
  const ys: number[] = []
  const push = (q: Point) => {
    xs.push(q.x)
    ys.push(q.y)
  }
  p.walls.filter((w) => w.visible).forEach((w) => wallPolygon(w).forEach(push))
  p.rooms.filter((r) => r.visible).forEach((r) => r.polygon.forEach(push))
  p.items
    .filter((i) => i.visible)
    .forEach((i) => {
      const b = itemWorldBounds(i)
      push({ x: b.minX, y: b.minY })
      push({ x: b.maxX, y: b.maxY })
    })
  if (!xs.length) return null
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
}

/** Enquadra os limites na área disponível, com margem em pixels. */
export function fitBounds(b: Bounds | null, size: { width: number; height: number }, padding = 32): Viewport {
  if (!b || size.width <= 0 || size.height <= 0) return { scale: 100, tx: size.width / 2, ty: size.height / 2 }
  const w = Math.max(0.5, b.maxX - b.minX)
  const h = Math.max(0.5, b.maxY - b.minY)
  const scale = clampScale(Math.min((size.width - padding * 2) / w, (size.height - padding * 2) / h))
  return { scale, tx: size.width / 2 - ((b.minX + b.maxX) / 2) * scale, ty: size.height / 2 - ((b.minY + b.maxY) / 2) * scale }
}

/** Passo da grade adequado ao zoom (linhas a pelo menos ~14 px de distância). */
export function gridStep(scale: number, base = 0.05): number {
  const steps = [base, 0.1, 0.25, 0.5, 1, 2, 5]
  return steps.find((s) => s * scale >= 14) ?? 5
}

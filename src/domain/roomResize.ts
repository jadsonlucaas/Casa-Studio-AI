/**
 * Definir o tamanho (medidas internas) de um cômodo retangular, levando junto as paredes que o cercam.
 *
 * - A largura (eixo X) muda movendo a parede da direita; se ela for fixa, move a da esquerda.
 * - O comprimento (eixo Y) muda movendo a parede de baixo; se ela for fixa, move a de cima.
 * - A parede movida vai inteira (com portas e janelas); as paredes perpendiculares que chegam
 *   nela esticam ou encolhem para continuar fechando o canto; o cômodo vizinho do outro lado
 *   acompanha.
 * - Paredes da residência com posição confirmada e elementos bloqueados nunca se movem
 *   (mesma regra do "Alinhar casa"), e cômodos com medidas confirmadas informadas pelo usuário
 *   não são redimensionados. Nesses casos nada muda e o motivo é devolvido.
 */
import { roundMeters } from './units'
import { isEditable, updateOpening, updateRoom, updateWall } from './operations'
import { isAlignAnchor } from './align'
import { polygonBounds, projectOnWall, wallLength } from './geometry'
import type { Point, Project, Room, Wall } from './schema'

export type RoomSide = 'esquerda' | 'direita' | 'cima' | 'baixo'
export type ResizeResult = { ok: true; project: Project; moved: RoomSide[] } | { ok: false; reason: string }

const TOL = 0.03

/** Retângulo alinhado aos eixos do cômodo, ou null se o cômodo não for retangular. */
export function roomRect(room: Room) {
  const pts: Point[] = []
  for (const q of room.polygon) if (!pts.some((r) => Math.abs(r.x - q.x) < 1e-6 && Math.abs(r.y - q.y) < 1e-6)) pts.push(q)
  if (pts.length !== 4) return null
  const b = polygonBounds(pts)
  const onCorner = pts.every((q) => (Math.abs(q.x - b.minX) < 1e-3 || Math.abs(q.x - b.maxX) < 1e-3) && (Math.abs(q.y - b.minY) < 1e-3 || Math.abs(q.y - b.maxY) < 1e-3))
  if (!onCorner || b.maxX - b.minX < 1e-3 || b.maxY - b.minY < 1e-3) return null
  return { minX: b.minX, maxX: b.maxX, minY: b.minY, maxY: b.maxY, width: b.maxX - b.minX, depth: b.maxY - b.minY }
}

/** O cômodo tem medidas confirmadas informadas pelo usuário (não pode ser redimensionado aqui)? */
export function isConfirmedRoom(room: Room) {
  return room.source === 'informado_usuario' && room.verification.dimensions === 'confirmado'
}

const isVertical = (w: Wall) => Math.abs(w.start.x - w.end.x) < 1e-3
const isHorizontal = (w: Wall) => Math.abs(w.start.y - w.end.y) < 1e-3

interface Rect {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

/** Paredes que formam um lado do cômodo (face interna — ou eixo — sobre o lado). */
function sideWalls(p: Project, r: Rect, side: RoomSide): Wall[] {
  const vertical = side === 'esquerda' || side === 'direita'
  const edge = side === 'esquerda' ? r.minX : side === 'direita' ? r.maxX : side === 'cima' ? r.minY : r.maxY
  const out = side === 'direita' || side === 'baixo' ? 1 : -1 // para fora do cômodo
  const [lo, hi] = vertical ? [r.minY, r.maxY] : [r.minX, r.maxX]
  return p.walls.filter((w) => {
    if (vertical ? !isVertical(w) : !isHorizontal(w)) return false
    const axis = vertical ? w.start.x : w.start.y
    const face = axis - out * (w.thickness / 2)
    if (Math.abs(face - edge) > TOL && Math.abs(axis - edge) > TOL) return false
    const a = vertical ? Math.min(w.start.y, w.end.y) : Math.min(w.start.x, w.end.x)
    const b = vertical ? Math.max(w.start.y, w.end.y) : Math.max(w.start.x, w.end.x)
    return Math.min(b, hi) - Math.max(a, lo) > 0.05
  })
}

/** Mantém a abertura no mesmo ponto absoluto quando a parede muda de comprimento. */
function keepOpenings(p: Project, before: Wall): Project {
  const after = p.walls.find((w) => w.id === before.id)!
  const L0 = wallLength(before) || 1
  const L = wallLength(after)
  for (const op of p.openings.filter((o) => o.wallId === before.id)) {
    const c = { x: before.start.x + ((before.end.x - before.start.x) * op.offset) / L0, y: before.start.y + ((before.end.y - before.start.y) * op.offset) / L0 }
    const half = Math.min(op.width, L) / 2
    const offset = roundMeters(Math.min(Math.max(projectOnWall(after, c).t, half), L - half))
    if (Math.abs(offset - op.offset) > 5e-4) p = updateOpening(p, op.id, { offset })
  }
  return p
}

function moveSide(p: Project, room: Room, r: Rect, side: RoomSide, delta: number): { project: Project } | { reason: string } {
  const vertical = side === 'esquerda' || side === 'direita'
  const edge = side === 'esquerda' ? r.minX : side === 'direita' ? r.maxX : side === 'cima' ? r.minY : r.maxY
  const out = side === 'direita' || side === 'baixo' ? 1 : -1
  const walls = sideWalls(p, r, side)
  const fixed = walls.find((w) => isAlignAnchor(p, w))
  if (fixed) return { reason: `A parede "${fixed.name}" é fixa (bloqueada ou com posição confirmada).` }
  const T = walls.reduce((m, w) => Math.max(m, w.thickness), 0)
  const c = (pt: Point) => (vertical ? pt.x : pt.y)
  const cross = (pt: Point) => (vertical ? pt.y : pt.x)
  const shift = (pt: Point): Point => (vertical ? { x: roundMeters(pt.x + delta), y: pt.y } : { x: pt.x, y: roundMeters(pt.y + delta) })
  const inBand = (v: number) => (out > 0 ? v >= edge - TOL && v <= edge + T + TOL : v <= edge + TOL && v >= edge - T - TOL)
  let next = p

  // 1) Paredes do lado: movidas inteiras (aberturas vão junto).
  const sideIds = new Set(walls.map((w) => w.id))
  for (const w of walls) {
    next = updateWall(next, w.id, { start: shift(w.start), end: shift(w.end) })
    if (next.walls.find((x) => x.id === w.id)!.start === w.start) return { reason: `A parede "${w.name}" não pode ser alterada.` }
  }

  // 2) Paredes perpendiculares que chegam nesse lado: a ponta acompanha.
  for (const w of p.walls) {
    if (sideIds.has(w.id) || (vertical ? !isHorizontal(w) : !isVertical(w))) continue
    // A ponta precisa encostar numa das paredes movidas (em qualquer ponto do comprimento dela).
    const ends = (['start', 'end'] as const).filter((k) => inBand(c(w[k])) && walls.some((sw) => cross(w[k]) >= Math.min(cross(sw.start), cross(sw.end)) - T - TOL && cross(w[k]) <= Math.max(cross(sw.start), cross(sw.end)) + T + TOL))
    if (!ends.length) continue
    if (isAlignAnchor(p, w)) return { reason: `A parede "${w.name}" é fixa (bloqueada ou com posição confirmada).` }
    const patch: Partial<Wall> = {}
    for (const k of ends) patch[k] = shift(w[k])
    const cand = { ...w, ...patch }
    if (wallLength(cand) < 0.1) return { reason: `A parede "${w.name}" ficaria pequena demais.` }
    next = updateWall(next, w.id, patch)
    next = keepOpenings(next, w)
  }

  // 3) O próprio cômodo e o vizinho do outro lado da parede.
  const near = (v: number, target: number) => Math.abs(v - target) < TOL
  const poly = room.polygon.map((q) => (near(c(q), edge) ? shift(q) : q))
  next = updateRoom(next, room.id, { polygon: poly })
  // Outros cômodos encostados nas paredes movidas (do mesmo lado ou do outro lado) acompanham.
  const outer = edge + out * T
  const alongWall = (q: Point) =>
    walls.some((w) => {
      const a = Math.min(cross(w.start), cross(w.end)) - TOL
      const b = Math.max(cross(w.start), cross(w.end)) + TOL
      return cross(q) >= a && cross(q) <= b
    })
  for (const other of walls.length ? p.rooms : []) {
    if (other.id === room.id) continue
    const hit = (q: Point) => (near(c(q), edge) || near(c(q), outer)) && alongWall(q)
    if (!other.polygon.some(hit)) continue
    if (!isEditable(p, { type: 'room', id: other.id }) || isConfirmedRoom(other)) return { reason: `O cômodo vizinho "${other.name}" tem medidas confirmadas ou está bloqueado.` }
    next = updateRoom(next, other.id, { polygon: other.polygon.map((q) => (hit(q) ? shift(q) : q)) })
  }
  return { project: next }
}

/**
 * Define largura (X) e/ou comprimento (Y) internos do cômodo. Valores em metros.
 * `prefer` escolhe o lado que se move (senão: direita/baixo, ou o oposto se for fixo).
 */
export function resizeRoom(p: Project, roomId: string, size: { width?: number; depth?: number }, prefer?: { x?: 'esquerda' | 'direita'; y?: 'cima' | 'baixo' }): ResizeResult {
  const room = p.rooms.find((r) => r.id === roomId)
  if (!room) return { ok: false, reason: 'Cômodo não encontrado.' }
  if (p.settings.structureLocked) return { ok: false, reason: 'A estrutura está bloqueada.' }
  if (!isEditable(p, { type: 'room', id: roomId })) return { ok: false, reason: 'O cômodo está bloqueado.' }
  if (isConfirmedRoom(room)) return { ok: false, reason: 'Este cômodo tem medidas confirmadas e não é redimensionado.' }
  const rect = roomRect(room)
  if (!rect) return { ok: false, reason: 'Só é possível definir o tamanho de cômodos retangulares.' }

  let next = p
  const moved: RoomSide[] = []
  for (const axis of ['x', 'y'] as const) {
    const want = axis === 'x' ? size.width : size.depth
    if (want === undefined) continue
    if (!(want >= 0.3) || !Number.isFinite(want)) return { ok: false, reason: 'Informe uma medida de pelo menos 30 cm.' }
    const curRoom = next.rooms.find((r) => r.id === roomId)!
    const r = roomRect(curRoom)!
    const cur = axis === 'x' ? r.width : r.depth
    const diff = roundMeters(want) - cur
    if (Math.abs(diff) < 5e-4) continue
    const order: RoomSide[] = axis === 'x' ? (prefer?.x === 'esquerda' ? ['esquerda', 'direita'] : ['direita', 'esquerda']) : prefer?.y === 'cima' ? ['cima', 'baixo'] : ['baixo', 'cima']
    let reason = ''
    let done = false
    for (const side of order) {
      const delta = side === 'direita' || side === 'baixo' ? diff : -diff
      const res = moveSide(next, curRoom, r, side, delta)
      if ('project' in res) {
        next = res.project
        moved.push(side)
        done = true
        break
      }
      reason ||= res.reason
    }
    if (!done) return { ok: false, reason: `Nenhum dos dois lados pode se mover. ${reason}` }
  }
  return { ok: true, project: next, moved }
}

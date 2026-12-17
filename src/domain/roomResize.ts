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
import { projectOnWall, wallLength } from './geometry'
import type { Point, Project, Room, Wall } from './schema'

export type RoomSide = 'esquerda' | 'direita' | 'cima' | 'baixo'
export type ResizeResult = { ok: true; project: Project; moved: RoomSide[] } | { ok: false; reason: string }

const TOL = 0.06

/** Tolerância para um cômodo desenhado à mão ainda contar como retangular (m). */
export const RECT_TOL = 0.1

/** Remove pontos repetidos e pontos no meio de um lado reto. */
function simplify(poly: Point[]): Point[] {
  let pts = poly.filter((q, i) => {
    const prev = poly[(i - 1 + poly.length) % poly.length]
    return Math.hypot(q.x - prev.x, q.y - prev.y) > 1e-4
  })
  let changed = true
  while (changed && pts.length > 3) {
    changed = false
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i - 1 + pts.length) % pts.length]
      const q = pts[i]
      const b = pts[(i + 1) % pts.length]
      const L = Math.hypot(b.x - a.x, b.y - a.y)
      const d = L < 1e-9 ? 0 : Math.abs((b.x - a.x) * (a.y - q.y) - (a.x - q.x) * (b.y - a.y)) / L
      if (d < 0.03) {
        pts = pts.filter((_, j) => j !== i)
        changed = true
        break
      }
    }
  }
  return pts
}

/**
 * Retângulo alinhado aos eixos do cômodo, ou null se ele não for (quase) retangular.
 * Cômodos desenhados à mão com lados até 10 cm fora de esquadro contam; o retângulo usa a média
 * de cada lado e `exact` indica se o desenho já é um retângulo perfeito.
 */
export function roomRect(room: Room) {
  const pts = simplify(room.polygon)
  if (pts.length !== 4) return null
  const byX = [...pts].sort((a, b) => a.x - b.x)
  const byY = [...pts].sort((a, b) => a.y - b.y)
  const [l1, l2, r1, r2] = byX
  const [t1, t2, b1, b2] = byY
  if (Math.abs(l1.x - l2.x) > RECT_TOL || Math.abs(r1.x - r2.x) > RECT_TOL || Math.abs(t1.y - t2.y) > RECT_TOL || Math.abs(b1.y - b2.y) > RECT_TOL) return null
  const minX = (l1.x + l2.x) / 2
  const maxX = (r1.x + r2.x) / 2
  const minY = (t1.y + t2.y) / 2
  const maxY = (b1.y + b2.y) / 2
  if (maxX - minX < 0.1 || maxY - minY < 0.1) return null
  // Cada canto precisa estar perto de um canto do retângulo (descarta formas em "Z" etc.).
  const corners = [pt(minX, minY), pt(maxX, minY), pt(maxX, maxY), pt(minX, maxY)]
  if (!corners.every((c) => pts.some((q) => Math.abs(q.x - c.x) <= RECT_TOL && Math.abs(q.y - c.y) <= RECT_TOL))) return null
  const exact = Math.abs(l1.x - l2.x) < 1e-6 && Math.abs(r1.x - r2.x) < 1e-6 && Math.abs(t1.y - t2.y) < 1e-6 && Math.abs(b1.y - b2.y) < 1e-6 && room.polygon.length === 4
  return { minX, maxX, minY, maxY, width: maxX - minX, depth: maxY - minY, exact }
}
const pt = (x: number, y: number): Point => ({ x, y })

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

function moveSide(p: Project, room: Room, r: Rect, side: RoomSide, delta: number, withWalls = true): { project: Project } | { reason: string } {
  const vertical = side === 'esquerda' || side === 'direita'
  const edge = side === 'esquerda' ? r.minX : side === 'direita' ? r.maxX : side === 'cima' ? r.minY : r.maxY
  const out = side === 'direita' || side === 'baixo' ? 1 : -1
  const found = sideWalls(p, r, side)
  const walls = withWalls ? found : []
  // Parede torta (fora de esquadro) nesse lado: não dá para mover junto com segurança.
  const [lo0, hi0] = vertical ? [r.minY, r.maxY] : [r.minX, r.maxX]
  const tilted = withWalls && p.walls.find((w) => {
    if (isVertical(w) || isHorizontal(w)) return false
    const mid = vertical ? (w.start.x + w.end.x) / 2 : (w.start.y + w.end.y) / 2
    const a = vertical ? Math.min(w.start.y, w.end.y) : Math.min(w.start.x, w.end.x)
    const b = vertical ? Math.max(w.start.y, w.end.y) : Math.max(w.start.x, w.end.x)
    const spanAxis = vertical ? Math.abs(w.start.x - w.end.x) : Math.abs(w.start.y - w.end.y)
    return spanAxis < 0.3 && Math.abs(mid - edge) < 0.3 && Math.min(b, hi0) - Math.max(a, lo0) > 0.3
  })
  if (tilted) return { reason: `A parede "${tilted.name}" está um pouco torta. Use "Alinhar casa" (aba Paredes) e tente de novo.` }
  // Lado preso a parede fixa não se move (nem só o desenho, para não invadir a parede).
  const fixed = found.find((w) => isAlignAnchor(p, w))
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
  const nr = { ...r }
  if (side === 'esquerda') nr.minX = roundMeters(r.minX + delta)
  if (side === 'direita') nr.maxX = roundMeters(r.maxX + delta)
  if (side === 'cima') nr.minY = roundMeters(r.minY + delta)
  if (side === 'baixo') nr.maxY = roundMeters(r.maxY + delta)
  next = updateRoom(next, room.id, { polygon: [pt(nr.minX, nr.minY), pt(nr.maxX, nr.minY), pt(nr.maxX, nr.maxY), pt(nr.minX, nr.maxY)] })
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
export function resizeRoom(
  p: Project,
  roomId: string,
  size: { width?: number; depth?: number },
  prefer?: { x?: 'esquerda' | 'direita'; y?: 'cima' | 'baixo' },
  opts: { withWalls?: boolean } = {},
): ResizeResult {
  const withWalls = opts.withWalls ?? true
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
      const res = moveSide(next, curRoom, r, side, delta, withWalls)
      if ('project' in res) {
        next = res.project
        moved.push(side)
        done = true
        break
      }
      if (!reason || res.reason.includes('Alinhar casa')) reason = res.reason
    }
    if (!done) return { ok: false, reason: `Nenhum dos dois lados pode se mover. ${reason}` }
  }
  return { ok: true, project: next, moved }
}

/**
 * "Tirar fotos" da casa: escolhe de onde fotografar cada ambiente por dentro.
 *
 * Para cada ambiente visível: uma foto a partir de até 4 cantos e uma a partir das duas paredes
 * mais distantes entre si, sempre olhando para o meio do ambiente. A câmera fica na altura dos
 * olhos, dentro do ambiente, fora de paredes e de móveis altos (móveis baixos não atrapalham).
 * Só lê o projeto; nada aqui altera medidas.
 */
import type { Item, Point, Project, Room } from './schema'
import { distance, itemWorldFootprint, pointInPolygon, pointToSegmentDistance, polygonBounds, polygonCentroid, wallDir, wallNormal, wallPolygon } from './geometry'

/** Altura da câmera (olhos de uma pessoa) e do ponto para onde ela olha (m). */
export const PHOTO_EYE = 1.5
export const PHOTO_LOOK = 1.0
/** Folga mínima entre a câmera e paredes ou móveis altos (m). */
export const PHOTO_CLEARANCE = 0.12
const MAX_CORNERS = 4
/** Duas fotos do mesmo ambiente tiradas de mais perto que isto seriam praticamente iguais (m). */
const MIN_SPACING = 0.4

export interface PhotoShot {
  id: string
  roomId: string
  roomName: string
  /** Número da foto dentro do ambiente, a partir de 1. */
  index: number
  position: Point
  target: Point
}

interface Obstacles {
  room: Room
  walls: { a: Point; b: Point; half: number }[]
  tall: Point[][]
}

function edges(poly: Point[]): [Point, Point][] {
  return poly.map((p, i) => [p, poly[(i + 1) % poly.length]])
}

const edgeDistance = (p: Point, poly: Point[]) => Math.min(...edges(poly).map(([a, b]) => pointToSegmentDistance(p, a, b)))

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

/** O móvel ocupa a altura da câmera (armário alto, geladeira, armário suspenso). */
const atEyeLevel = (i: Item) => i.visible && i.elevation < PHOTO_EYE + 0.1 && i.elevation + i.height > PHOTO_EYE - 0.1

function isFree(o: Obstacles, p: Point, margin: number) {
  return (
    pointInPolygon(p, o.room.polygon) &&
    o.walls.every((w) => pointToSegmentDistance(p, w.a, w.b) >= w.half + margin) &&
    o.tall.every((poly) => !pointInPolygon(p, poly) && edgeDistance(p, poly) >= margin)
  )
}

/** Quanto dá para ver em linha reta de `from` até `to` antes de um obstáculo (m). */
function clearView(o: Obstacles, from: Point, to: Point) {
  const d = distance(from, to)
  for (let s = 0.05; s < d; s += 0.05) {
    const k = s / d
    if (!isFree(o, { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }, 0)) return s
  }
  return d
}

/** Meio do ambiente; em formas como "L", onde o centro cai fora, o ponto interno mais afastado das bordas. */
function roomCenter(room: Room): Point {
  const c = polygonCentroid(room.polygon)
  if (pointInPolygon(c, room.polygon)) return c
  const b = polygonBounds(room.polygon)
  let best = c
  let bestD = 0
  for (let i = 1; i < 20; i++)
    for (let j = 1; j < 20; j++) {
      const p = { x: b.minX + ((b.maxX - b.minX) * i) / 20, y: b.minY + ((b.maxY - b.minY) * j) / 20 }
      const d = pointInPolygon(p, room.polygon) ? edgeDistance(p, room.polygon) : 0
      if (d > bestD) {
        bestD = d
        best = p
      }
    }
  return best
}

/** Escolhe até `n` pontos bem espalhados, começando pelo mais distante de `from`. */
function spread(points: Point[], from: Point, n: number): Point[] {
  const left = [...points]
  const out: Point[] = []
  while (left.length && out.length < n) {
    const refs = out.length ? out : [from]
    const score = (p: Point) => Math.min(...refs.map((r) => distance(p, r)))
    left.sort((a, b) => score(b) - score(a))
    out.push(left.shift()!)
  }
  return out
}

/** Vértices que são mesmo cantos (ignora pontos no meio de uma parede reta). */
function corners(poly: Point[]): Point[] {
  return poly.filter((p, i) => {
    const a = poly[(i + poly.length - 1) % poly.length]
    const b = poly[(i + 1) % poly.length]
    const turn = Math.abs(Math.sin(Math.atan2(p.y - a.y, p.x - a.x) - Math.atan2(b.y - p.y, b.x - p.x)))
    return turn > 0.2
  })
}

/** Anda da borda em direção ao centro até achar um lugar livre e com boa visão. */
function standNear(o: Obstacles, border: Point, center: Point): Point | null {
  const d = distance(border, center)
  let best: Point | null = null
  let bestView = 0
  for (let s = 0.15; s <= d * 0.7; s += 0.05) {
    const k = s / d
    const p = { x: border.x + (center.x - border.x) * k, y: border.y + (center.y - border.y) * k }
    if (!isFree(o, p, PHOTO_CLEARANCE)) continue
    const view = clearView(o, p, center) / distance(p, center)
    if (view >= 0.999) return p
    if (view > bestView) {
      bestView = view
      best = p
    }
  }
  return best
}

/** Posições de câmera para fotografar um ambiente (vazio se não couber uma câmera nele). */
export function roomShots(project: Project, room: Room): PhotoShot[] {
  const o: Obstacles = {
    room,
    walls: project.walls.filter((w) => w.visible).map((w) => ({ a: w.start, b: w.end, half: w.thickness / 2 })),
    tall: project.items.filter(atEyeLevel).map(itemWorldFootprint),
  }
  const center = roomCenter(room)
  const fromCorners = spread(corners(room.polygon), center, MAX_CORNERS)
  const fromWalls = spread(
    edges(room.polygon)
      .filter(([a, b]) => distance(a, b) >= 0.8)
      .map(([a, b]) => mid(a, b)),
    center,
    2,
  )
  const positions: Point[] = []
  for (const border of [...fromCorners, ...fromWalls]) {
    const p = standNear(o, border, center)
    if (p && positions.every((q) => distance(p, q) >= MIN_SPACING)) positions.push(p)
  }
  return positions.map((position, i) => ({ id: `${room.id}-${i + 1}`, roomId: room.id, roomName: room.name, index: i + 1, position, target: center }))
}

/** Todas as fotos internas da casa, na ordem dos ambientes. */
export function interiorShots(project: Project): PhotoShot[] {
  return project.rooms.filter((r) => r.visible).flatMap((r) => roomShots(project, r))
}

/** Retângulo da planta 2D com tudo o que é desenhado (inclui o giro das portas); null se não há nada. */
export function planBounds(project: Project) {
  const walls = project.walls.filter((w) => w.visible)
  const points: Point[] = [
    ...walls.flatMap(wallPolygon),
    ...project.rooms.filter((r) => r.visible).flatMap((r) => r.polygon),
    ...project.items.filter((i) => i.visible).flatMap(itemWorldFootprint),
    ...project.measurements.flatMap((m) => [m.a, m.b]),
  ]
  for (const w of walls) {
    const d = wallDir(w)
    for (const o of project.openings) {
      if (o.wallId !== w.id || !o.visible || o.kind !== 'door') continue
      // A folha aberta alcança, no máximo, a própria largura para os lados e para a frente.
      const c = { x: w.start.x + d.x * o.offset, y: w.start.y + d.y * o.offset }
      const n = wallNormal(w)
      const side = o.swing === 'left' ? 1 : -1
      const reach = side * (o.width + w.thickness / 2)
      for (const k of [-0.5, 0.5]) points.push({ x: c.x + d.x * o.width * k + n.x * reach, y: c.y + d.y * o.width * k + n.y * reach })
    }
  }
  return points.length ? polygonBounds(points) : null
}

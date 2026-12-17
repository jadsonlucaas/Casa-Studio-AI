import polygonClipping from 'polygon-clipping'
import type { Item, Opening, Point, Room, Wall } from './schema'

export const EPS = 1e-9

export const add = (a: Point, b: Point): Point => ({ x: a.x + b.x, y: a.y + b.y })
export const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
export const scale = (a: Point, s: number): Point => ({ x: a.x * s, y: a.y * s })
export const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y
export const len = (a: Point) => Math.hypot(a.x, a.y)
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const deg2rad = (d: number) => (d * Math.PI) / 180
export const normalizeAngle = (deg: number) => ((deg % 360) + 360) % 360

/** Área de polígono simples (fórmula do laço), sempre positiva. */
export function polygonArea(poly: Point[]): number {
  let s = 0
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    s += a.x * b.y - b.x * a.y
  }
  return Math.abs(s) / 2
}

export function polygonPerimeter(poly: Point[]): number {
  let p = 0
  for (let i = 0; i < poly.length; i++) p += distance(poly[i], poly[(i + 1) % poly.length])
  return p
}

export function polygonCentroid(poly: Point[]): Point {
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    const f = p.x * q.y - q.x * p.y
    a += f
    cx += (p.x + q.x) * f
    cy += (p.y + q.y) * f
  }
  if (Math.abs(a) < EPS) {
    const n = poly.length
    return { x: poly.reduce((s, p) => s + p.x, 0) / n, y: poly.reduce((s, p) => s + p.y, 0) / n }
  }
  return { x: cx / (3 * a), y: cy / (3 * a) }
}

export function pointInPolygon(pt: Point, poly: Point[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

export function polygonBounds(poly: Point[]) {
  const xs = poly.map((p) => p.x)
  const ys = poly.map((p) => p.y)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

/** Rotaciona ponto local (horário na planta, Y para baixo). */
export function rotatePoint(p: Point, deg: number): Point {
  const r = deg2rad(deg)
  const c = Math.cos(r)
  const s = Math.sin(r)
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }
}

export function localToWorld(item: Pick<Item, 'position' | 'rotation'>, p: Point): Point {
  return add(item.position, rotatePoint(p, item.rotation))
}

export function worldToLocal(item: Pick<Item, 'position' | 'rotation'>, p: Point): Point {
  return rotatePoint(sub(p, item.position), -item.rotation)
}

/** Profundidade total ocupada pelo item na planta (sofás em L / retráteis abertos). */
export function itemFootprintDepth(item: Item): number {
  if (item.sofa) {
    const s = item.sofa
    if (s.sofaType === 'retratil') {
      if (s.retractState === 'aberto') return s.openDepth
      if (s.retractState === 'parcial') return (s.closedDepth + s.openDepth) / 2
      return s.closedDepth
    }
    if (s.sofaType === 'L' || s.sofaType === 'chaise') return Math.max(item.depth, s.chaiseLength)
  }
  if (item.counter?.layout === 'L') return Math.max(item.depth, item.counter.returnLength)
  return item.depth
}

/**
 * Polígono(s) locais da projeção do item na planta, centrados na origem
 * do retângulo envolvente (largura × profundidade total).
 */
export function itemLocalFootprint(item: Item): Point[] {
  const w = item.width
  const D = itemFootprintDepth(item)
  const s = item.sofa
  if (s && (s.sofaType === 'L' || s.sofaType === 'chaise') && s.chaiseLength > item.depth) {
    // Encosto em -D/2; corpo de profundidade item.depth; chaise com comprimento total chaiseLength.
    const top = -D / 2
    const bodyBottom = top + item.depth
    const bottom = top + s.chaiseLength
    const chaiseW = Math.min(w, Math.max(0.6, w / Math.max(2, s.seats)))
    // Lado da chaise do ponto de vista de quem está sentado (olhando para +Y): esquerda = +X.
    if (s.chaiseSide === 'esquerda') {
      return [
        { x: -w / 2, y: top },
        { x: w / 2, y: top },
        { x: w / 2, y: bottom },
        { x: w / 2 - chaiseW, y: bottom },
        { x: w / 2 - chaiseW, y: bodyBottom },
        { x: -w / 2, y: bodyBottom },
      ]
    }
    return [
      { x: -w / 2, y: top },
      { x: w / 2, y: top },
      { x: w / 2, y: bodyBottom },
      { x: -w / 2 + chaiseW, y: bodyBottom },
      { x: -w / 2 + chaiseW, y: bottom },
      { x: -w / 2, y: bottom },
    ]
  }
  const c = item.counter
  if (c?.layout === 'L' && c.returnLength > item.depth) {
    // Fundo em -D/2; tampo principal com a profundidade do item; retorno até returnLength.
    // "direita" = +X (olhando de frente para a bancada, de costas para a planta "de baixo").
    const top = -D / 2
    const mainBottom = top + item.depth
    const bottom = top + c.returnLength
    const rw = Math.min(w, c.returnWidth)
    if (c.side === 'direita') {
      return [
        { x: -w / 2, y: top },
        { x: w / 2, y: top },
        { x: w / 2, y: bottom },
        { x: w / 2 - rw, y: bottom },
        { x: w / 2 - rw, y: mainBottom },
        { x: -w / 2, y: mainBottom },
      ]
    }
    return [
      { x: -w / 2, y: top },
      { x: w / 2, y: top },
      { x: w / 2, y: mainBottom },
      { x: -w / 2 + rw, y: mainBottom },
      { x: -w / 2 + rw, y: bottom },
      { x: -w / 2, y: bottom },
    ]
  }
  return [
    { x: -w / 2, y: -D / 2 },
    { x: w / 2, y: -D / 2 },
    { x: w / 2, y: D / 2 },
    { x: -w / 2, y: D / 2 },
  ]
}

export function itemWorldFootprint(item: Item): Point[] {
  return itemLocalFootprint(item).map((p) => localToWorld(item, p))
}

export function itemWorldBounds(item: Item) {
  return polygonBounds(itemWorldFootprint(item))
}

type Ring = [number, number][]
const toRing = (poly: Point[]): Ring => {
  const r: Ring = poly.map((p) => [p.x, p.y])
  r.push([poly[0].x, poly[0].y])
  return r
}

function multiPolygonArea(mp: polygonClipping.MultiPolygon): number {
  let total = 0
  for (const poly of mp) {
    poly.forEach((ring, idx) => {
      const pts = ring.slice(0, -1).map(([x, y]) => ({ x, y }))
      const a = polygonArea(pts)
      total += idx === 0 ? a : -a
    })
  }
  return total
}

/** Área da UNIÃO dos polígonos (sem dupla contagem de sobreposições). */
export function unionArea(polys: Point[][]): number {
  if (polys.length === 0) return 0
  const geoms = polys.map((p) => [toRing(p)] as polygonClipping.Polygon)
  const u = polygonClipping.union(geoms[0], ...geoms.slice(1))
  return multiPolygonArea(u)
}

/** Área da união dos polígonos limitada ao polígono do ambiente. */
export function unionAreaWithin(polys: Point[][], container: Point[]): number {
  if (polys.length === 0) return 0
  const geoms = polys.map((p) => [toRing(p)] as polygonClipping.Polygon)
  const u = polygonClipping.union(geoms[0], ...geoms.slice(1))
  const inter = polygonClipping.intersection(u, [toRing(container)])
  return multiPolygonArea(inter)
}

/** Itens que tocam o piso (contam como área ocupada). */
export function isFloorItem(item: Item): boolean {
  return item.visible && item.elevation < 0.05 && item.kind !== 'lighting'
}

export function roomStats(room: Room, items: Item[]) {
  const area = polygonArea(room.polygon)
  const perimeter = polygonPerimeter(room.polygon)
  const footprints = items.filter(isFloorItem).map(itemWorldFootprint)
  const occupied = unionAreaWithin(footprints, room.polygon)
  return { area, perimeter, occupied, free: Math.max(0, area - occupied) }
}

/* ---------------- Paredes ---------------- */

export function wallLength(w: Pick<Wall, 'start' | 'end'>) {
  return distance(w.start, w.end)
}

export function wallDir(w: Pick<Wall, 'start' | 'end'>): Point {
  const d = sub(w.end, w.start)
  const l = len(d)
  return l < EPS ? { x: 1, y: 0 } : scale(d, 1 / l)
}

/** Normal do lado "esquerdo" (em coordenadas Y-para-baixo é ( dy, -dx )). */
export function wallNormal(w: Pick<Wall, 'start' | 'end'>): Point {
  const d = wallDir(w)
  return { x: d.y, y: -d.x }
}

export function wallAngleDeg(w: Pick<Wall, 'start' | 'end'>): number {
  const d = sub(w.end, w.start)
  return (Math.atan2(d.y, d.x) * 180) / Math.PI
}

export function wallPolygon(w: Wall): Point[] {
  const n = scale(wallNormal(w), w.thickness / 2)
  return [add(w.start, n), add(w.end, n), sub(w.end, n), sub(w.start, n)]
}

/** Projeta ponto no eixo da parede: t em metros desde o início e distância perpendicular. */
export function projectOnWall(w: Pick<Wall, 'start' | 'end'>, p: Point) {
  const d = wallDir(w)
  const L = wallLength(w)
  const t = dot(sub(p, w.start), d)
  const tc = Math.max(0, Math.min(L, t))
  const closest = add(w.start, scale(d, tc))
  return { t, tClamped: tc, closest, dist: distance(p, closest) }
}

export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  return projectOnWall({ start: a, end: b }, p).dist
}

/** Intervalos [u0,u1] ocupados por aberturas ao longo da parede, ordenados. */
export function openingSpans(wall: Wall, openings: Opening[]) {
  const L = wallLength(wall)
  return openings
    .filter((o) => o.wallId === wall.id)
    .map((o) => ({
      opening: o,
      u0: Math.max(0, o.offset - o.width / 2),
      u1: Math.min(L, o.offset + o.width / 2),
      v0: o.sillHeight,
      v1: Math.min(wall.height, o.sillHeight + o.height),
    }))
    .sort((a, b) => a.u0 - b.u0)
}

export interface WallPiece {
  u0: number
  u1: number
  v0: number
  v1: number
}

/** Divide a parede em retângulos sólidos (no plano u × altura) descontando as aberturas. */
export function wallSolidPieces(wall: Wall, openings: Opening[]): WallPiece[] {
  const L = wallLength(wall)
  const H = wall.height
  const spans = openingSpans(wall, openings)
  const pieces: WallPiece[] = []
  let cursor = 0
  for (const s of spans) {
    if (s.u0 > cursor + EPS) pieces.push({ u0: cursor, u1: s.u0, v0: 0, v1: H })
    if (s.v0 > EPS) pieces.push({ u0: s.u0, u1: s.u1, v0: 0, v1: s.v0 })
    if (s.v1 < H - EPS) pieces.push({ u0: s.u0, u1: s.u1, v0: s.v1, v1: H })
    cursor = Math.max(cursor, s.u1)
  }
  if (cursor < L - EPS) pieces.push({ u0: cursor, u1: L, v0: 0, v1: H })
  return pieces
}

/** Intervalos sólidos ao longo da parede na planta (aberturas viram vãos). */
export function wallPlanSegments(wall: Wall, openings: Opening[]): [number, number][] {
  const L = wallLength(wall)
  const spans = openingSpans(wall, openings)
  const segs: [number, number][] = []
  let cursor = 0
  for (const s of spans) {
    if (s.u0 > cursor + EPS) segs.push([cursor, s.u0])
    cursor = Math.max(cursor, s.u1)
  }
  if (cursor < L - EPS) segs.push([cursor, L])
  return segs
}

/** Menor distância entre dois polígonos convexos/simples (0 se sobrepostos). */
export function polygonDistance(a: Point[], b: Point[]): number {
  if (a.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, a))) return 0
  let best = Infinity
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i]
    const a2 = a[(i + 1) % a.length]
    for (let j = 0; j < b.length; j++) {
      const b1 = b[j]
      const b2 = b[(j + 1) % b.length]
      if (segmentsIntersect(a1, a2, b1, b2)) return 0
      best = Math.min(best, pointToSegmentDistance(a1, b1, b2), pointToSegmentDistance(b1, a1, a2))
    }
  }
  return best
}

function orient(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
}
function segmentsIntersect(p1: Point, p2: Point, p3: Point, p4: Point) {
  const d1 = orient(p3, p4, p1)
  const d2 = orient(p3, p4, p2)
  const d3 = orient(p1, p2, p3)
  const d4 = orient(p1, p2, p4)
  return d1 * d2 < 0 && d3 * d4 < 0
}

export function itemDistance(a: Item, b: Item): number {
  return polygonDistance(itemWorldFootprint(a), itemWorldFootprint(b))
}

/**
 * Distâncias livres do item até a face interna das paredes nas 4 direções
 * (eixos do mundo). Retorna segmentos para desenho de cotas.
 */
export function itemWallClearances(item: Item, walls: Wall[]) {
  const b = itemWorldBounds(item)
  const cx = (b.minX + b.maxX) / 2
  const cy = (b.minY + b.maxY) / 2
  const results: { dir: 'left' | 'right' | 'up' | 'down'; from: Point; to: Point; distance: number }[] = []
  const rays: { dir: 'left' | 'right' | 'up' | 'down'; origin: Point; d: Point }[] = [
    { dir: 'left', origin: { x: b.minX, y: cy }, d: { x: -1, y: 0 } },
    { dir: 'right', origin: { x: b.maxX, y: cy }, d: { x: 1, y: 0 } },
    { dir: 'up', origin: { x: cx, y: b.minY }, d: { x: 0, y: -1 } },
    { dir: 'down', origin: { x: cx, y: b.maxY }, d: { x: 0, y: 1 } },
  ]
  for (const r of rays) {
    let best = Infinity
    for (const w of walls) {
      if (!w.visible) continue
      const poly = wallPolygon(w)
      for (let i = 0; i < poly.length; i++) {
        const t = raySegment(r.origin, r.d, poly[i], poly[(i + 1) % poly.length])
        if (t !== null && t >= -1e-6 && t < best) best = t
      }
    }
    if (best < 20) {
      const t = Math.max(0, best)
      results.push({ dir: r.dir, from: r.origin, to: add(r.origin, scale(r.d, t)), distance: t })
    }
  }
  return results
}

function raySegment(o: Point, d: Point, a: Point, b: Point): number | null {
  const e = sub(b, a)
  const den = d.x * e.y - d.y * e.x
  if (Math.abs(den) < EPS) return null
  const ao = sub(a, o)
  const t = (ao.x * e.y - ao.y * e.x) / den
  const u = (ao.x * d.y - ao.y * d.x) / den
  if (u < -1e-9 || u > 1 + 1e-9) return null
  return t
}

export function snapValue(v: number, step: number) {
  return Math.round(v / step) * step
}

export function snapPoint(p: Point, step: number): Point {
  return { x: snapValue(p.x, step), y: snapValue(p.y, step) }
}

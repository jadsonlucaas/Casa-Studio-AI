import { shapeOf } from './catalog'
import { itemFootprintDepth, itemWorldFootprint, localToWorld, pointInPolygon, worldToLocal } from './geometry'
import type { Item, Point, Project } from './schema'

/**
 * Cuba de embutir: fica APOIADA no tampo de uma bancada (reta ou em L).
 * - A cota da base da cuba (elevation) é o topo do tampo; a cuba desce `height` abaixo dele.
 * - No 3D, a bancada ganha um furo do tamanho da abertura da cuba.
 */

/** Largura da borda (aba) da cuba que fica apoiada sobre o tampo. */
export const BASIN_RIM = 0.015
/** Tolerância para considerar a cuba "no nível" do tampo. */
const LEVEL_TOL = 0.02

export function isBasin(item: Pick<Item, 'catalogId'>): boolean {
  return shapeOf(item.catalogId) === 'basin'
}

/** Bancadas (tampos) que podem receber uma cuba. */
export function isCounter(item: Item): boolean {
  return item.catalogId === 'bancada' || !!item.counter
}

export function counterTop(counter: Item): number {
  return Math.round((counter.elevation + counter.height) * 10000) / 10000
}

/** Bancada visível (do mesmo pavimento) sob o ponto; com várias, a de tampo mais alto. */
export function counterUnder(items: Item[], pt: Point, floorId?: string, excludeId?: string): Item | undefined {
  let best: Item | undefined
  for (const it of items) {
    if (it.id === excludeId || !it.visible || !isCounter(it)) continue
    if (floorId && it.floorId !== floorId) continue
    if (!pointInPolygon(pt, itemWorldFootprint(it))) continue
    if (!best || counterTop(it) > counterTop(best)) best = it
  }
  return best
}

/** Assenta a cuba no tampo da bancada que estiver embaixo dela (só altera a altura da base). */
export function seatBasinPatch(items: Item[], basin: Item): Partial<Item> | null {
  if (!isBasin(basin)) return null
  const c = counterUnder(items, basin.position, basin.floorId, basin.id)
  if (!c) return null
  const top = counterTop(c)
  return Math.abs(basin.elevation - top) > 1e-6 ? { elevation: top } : null
}

/**
 * Posição para inserir uma cuba numa bancada: centro do tampo principal (o lado encostado no fundo),
 * alinhada com a bancada e com a profundidade limitada para caber no tampo.
 */
export function basinPlacement(counter: Item, basin: Pick<Item, 'width' | 'depth'>): Pick<Item, 'position' | 'rotation' | 'elevation' | 'width' | 'depth'> {
  const D = itemFootprintDepth(counter)
  const local = { x: 0, y: -D / 2 + counter.depth / 2 }
  const p = localToWorld(counter, local)
  return {
    position: { x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 },
    rotation: counter.rotation,
    elevation: counterTop(counter),
    width: Math.min(basin.width, Math.max(0.2, counter.width - 0.1)),
    depth: Math.min(basin.depth, Math.max(0.2, counter.depth - 0.1)),
  }
}

/** Bancada onde inserir uma nova cuba: a selecionada, a que está sob o ponto ou a última cadastrada. */
export function pickCounterForBasin(p: Project, selectedIds: string[], pt: Point): Item | undefined {
  const counters = p.items.filter((i) => i.visible && isCounter(i))
  return counters.find((c) => selectedIds.includes(c.id)) ?? counterUnder(counters, pt) ?? counters[counters.length - 1]
}

/** Abertura (furo no tampo) de uma cuba, em coordenadas da planta. */
export function basinOpening(basin: Item): Point[] {
  const hw = Math.max(0.01, basin.width / 2 - BASIN_RIM)
  const hd = Math.max(0.01, basin.depth / 2 - BASIN_RIM)
  return [
    { x: -hw, y: -hd },
    { x: hw, y: -hd },
    { x: hw, y: hd },
    { x: -hw, y: hd },
  ].map((q) => localToWorld(basin, q))
}

/** Furos que as cubas apoiadas fazem no tampo da bancada, em coordenadas locais da bancada. */
export function counterCutouts(counter: Item, items: Item[]): Point[][] {
  if (!isCounter(counter)) return []
  const fp = itemWorldFootprint(counter)
  const top = counterTop(counter)
  const out: Point[][] = []
  for (const b of items) {
    if (!b.visible || !isBasin(b) || b.floorId !== counter.floorId) continue
    if (Math.abs(b.elevation - top) > LEVEL_TOL) continue
    if (!pointInPolygon(b.position, fp)) continue
    const opening = basinOpening(b)
    // Só fura se a abertura couber inteira no tampo (furo pela borda deformaria o tampo).
    if (!opening.every((q) => pointInPolygon(q, fp))) continue
    out.push(opening.map((q) => worldToLocal(counter, q)))
  }
  return out
}

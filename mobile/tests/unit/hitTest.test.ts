import { hitTest } from '@/features/editor/hitTest'
import { polygonCentroid, wallDir } from '@shared/domain/geometry'
import { createResidenceProject } from '@shared/domain/seed'
import { byName, roomByName } from '../helpers/fixtures'

describe('seleção por toque (hitTest)', () => {
  const p = createResidenceProject()
  const tol = 22 / 100

  it('seleciona o móvel tocado', () => {
    const mesa = byName(p, 'Mesa de jantar')!
    expect(hitTest(p, mesa.position, tol)).toEqual({ type: 'item', id: mesa.id })
  })

  it('seleciona a abertura antes da parede', () => {
    const o = p.openings[0]
    const w = p.walls.find((x) => x.id === o.wallId)!
    const d = wallDir(w)
    const pt = { x: w.start.x + d.x * o.offset, y: w.start.y + d.y * o.offset }
    expect(hitTest(p, pt, tol)).toEqual({ type: 'opening', id: o.id })
  })

  it('seleciona a parede e o ambiente', () => {
    const w = p.walls.find((x) => !p.openings.some((o) => o.wallId === x.id)) ?? p.walls[0]
    const mid = { x: (w.start.x + w.end.x) / 2, y: (w.start.y + w.end.y) / 2 }
    const hit = hitTest(p, mid, tol)
    expect(hit?.type === 'wall' || hit?.type === 'opening' || hit?.type === 'item').toBe(true)
    const cozinha = roomByName(p, 'Cozinha')!
    const empty = { x: polygonCentroid(cozinha.polygon).x, y: 0.05 + 3.3 / 2 }
    const r = hitTest({ ...p, items: [] }, empty, tol)
    expect(r).toEqual({ type: 'room', id: cozinha.id })
  })

  it('retorna nada fora da planta', () => {
    expect(hitTest(p, { x: 50, y: 50 }, tol)).toBeNull()
  })
})

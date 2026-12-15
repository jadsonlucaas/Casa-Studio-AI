import {
  clampScale,
  fitBounds,
  gridStep,
  MAX_SCALE,
  MIN_SCALE,
  projectBounds,
  screenToWorld,
  worldToScreen,
  zoomAt,
} from '@/features/editor/viewport'
import { createResidenceProject } from '@shared/domain/seed'

describe('viewport da planta', () => {
  const v = { scale: 80, tx: 30, ty: -12 }

  it('converte tela ↔ mundo de forma inversa', () => {
    const w = { x: 1.234, y: 5.678 }
    const back = screenToWorld(v, worldToScreen(v, w))
    expect(back.x).toBeCloseTo(w.x, 9)
    expect(back.y).toBeCloseTo(w.y, 9)
  })

  it('mantém fixo o ponto sob os dedos durante a pinça', () => {
    const focal = { x: 200, y: 300 }
    const before = screenToWorld(v, focal)
    const z = zoomAt(v, focal, 1.7)
    const after = screenToWorld(z, focal)
    expect(after.x).toBeCloseTo(before.x, 9)
    expect(after.y).toBeCloseTo(before.y, 9)
  })

  it('limita o zoom', () => {
    expect(clampScale(1)).toBe(MIN_SCALE)
    expect(clampScale(1e6)).toBe(MAX_SCALE)
  })

  it('enquadra toda a residência na tela', () => {
    const p = createResidenceProject()
    const b = projectBounds(p)!
    const size = { width: 390, height: 700 }
    const f = fitBounds(b, size, 20)
    const tl = worldToScreen(f, { x: b.minX, y: b.minY })
    const br = worldToScreen(f, { x: b.maxX, y: b.maxY })
    expect(tl.x).toBeGreaterThanOrEqual(19.99)
    expect(tl.y).toBeGreaterThanOrEqual(19.99)
    expect(br.x).toBeLessThanOrEqual(size.width - 19.99)
    expect(br.y).toBeLessThanOrEqual(size.height - 19.99)
  })

  it('escolhe passos de grade legíveis', () => {
    expect(gridStep(400)).toBe(0.05)
    expect(gridStep(40) * 40).toBeGreaterThanOrEqual(14)
  })
})

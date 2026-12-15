import { describe, expect, it } from 'vitest'
import { createResidenceProject } from '../../src/domain/seed'
import { WALK_RADIUS, walkBlocked, walkStep } from '../../src/domain/walk'

/** Caminha em passos curtos de `from` na direção (dx, dy) por `dist` metros. */
function walk(p: ReturnType<typeof createResidenceProject>, from: { x: number; y: number }, dx: number, dy: number, dist: number) {
  let pos = from
  const n = Math.ceil(dist / 0.05)
  for (let i = 0; i < n; i++) pos = walkStep(p, pos, { x: pos.x + dx * 0.05, y: pos.y + dy * 0.05 })
  return pos
}

describe('Caminhar pela casa (perspectiva interna)', () => {
  const p = createResidenceProject()

  it('o meio da sala está livre', () => {
    expect(walkBlocked(p, { x: 1.5, y: 5.3 })).toBe(false)
  })

  it('não atravessa a parede do fundo da sala', () => {
    const end = walk(p, { x: 1.5, y: 5.3 }, 0, 1, 5)
    expect(end.y).toBeLessThan(7.25 - WALK_RADIUS + 0.01)
    expect(end.y).toBeGreaterThan(7.25 - WALK_RADIUS - 0.06)
  })

  it('desliza ao longo da parede quando anda na diagonal', () => {
    // rumo à parede direita da sala, em diagonal: encosta e continua andando ao longo dela
    const end = walk(p, { x: 2.0, y: 5.0 }, Math.SQRT1_2, -Math.SQRT1_2, 1.2)
    expect(end.x).toBeGreaterThan(2.7)
    expect(end.x).toBeLessThan(3 - WALK_RADIUS + 0.01)
    expect(end.y).toBeLessThan(4.3)
  })

  it('passa pelo vão entre a sala e a cozinha, mas não pela parede ao lado', () => {
    const viaVao = walk(p, { x: 0.55, y: 5 }, 0, -1, 4)
    expect(viaVao.y).toBeLessThan(3.3)
    const paredeCheia = walk(p, { x: 2.2, y: 5 }, 0, -1, 4)
    expect(paredeCheia.y).toBeGreaterThan(3.45)
  })

  it('sai pela porta da frente', () => {
    // porta na parede de baixo da sala (x de 1,95 a 2,75)
    const end = walk(p, { x: 2.35, y: 6 }, 0, 1, 2)
    expect(end.y).toBeGreaterThan(7.5)
  })

  it('não passa por janelas', () => {
    // janela da cozinha na parede de cima (peitoril 1,10 m)
    const end = walk(p, { x: 1.1, y: 1.5 }, 0, -1, 4)
    expect(end.y).toBeGreaterThan(0)
  })
})

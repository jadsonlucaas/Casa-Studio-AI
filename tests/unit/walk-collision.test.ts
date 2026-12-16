/**
 * Fase 1.1 — mecanismo único de colisão (teclado, joystick e toque usam walkCommand/walkStep).
 * Planta da residência: sala 3,00 × 3,80 (y de 3,45 a 7,25), cozinha 3,00 × 3,30 (y de 0 a 3,30).
 */
import { describe, expect, it } from 'vitest'
import { createResidenceProject } from '../../src/domain/seed'
import { resolvePosition, walkBlocked, walkCommand, walkStep, WALK_RADIUS } from '../../src/domain/walk'
import { updateWall } from '../../src/domain/operations'

const p = createResidenceProject()
const FWD_DOWN = { x: 0, y: 1 } // olhando para a frente da casa (parede de baixo da sala)
const FWD_UP = { x: 0, y: -1 }

/** Simula N quadros de entrada contínua com tempos de quadro variáveis. */
function hold(start: { x: number; y: number }, dir: { x: number; y: number }, forward: number, strafe: number, speed: number, frames: number[], opts = {}) {
  let pos = start
  for (const dt of frames) pos = walkCommand(p, pos, dir, forward, strafe, speed * Math.min(dt, 0.1), opts)
  return pos
}

describe('Colisão contínua compartilhada', () => {
  it('T15: teclado (passos de 0,15 m e 0,50 m com Shift) contra a parede → para antes dela', () => {
    let pos = { x: 1.5, y: 5.3 }
    for (let i = 0; i < 30; i++) pos = walkCommand(p, pos, FWD_DOWN, 1, 0, i % 2 ? 0.5 : 0.15)
    expect(pos.y).toBeLessThanOrEqual(7.25 - WALK_RADIUS + 1e-6)
    expect(walkBlocked(p, pos)).toBe(false)
  })

  it('T16: joystick (quadros variando de 4 ms a 100 ms) contra a parede → colisão respeitada', () => {
    const frames = Array.from({ length: 300 }, (_, i) => [0.004, 0.016, 0.033, 0.1][i % 4])
    const pos = hold({ x: 1.5, y: 5.3 }, FWD_DOWN, 1, 0, 1.2, frames)
    expect(pos.y).toBeLessThanOrEqual(7.25 - WALK_RADIUS + 1e-6)
    expect(pos.y).toBeGreaterThan(7.25 - WALK_RADIUS - 0.06)
  })

  it('T17: porta e vão válidos dão passagem (sala → rua; sala → cozinha)', () => {
    const rua = hold({ x: 2.35, y: 6 }, FWD_DOWN, 1, 0, 1.2, Array(200).fill(0.016))
    expect(rua.y).toBeGreaterThan(7.6)
    const cozinha = hold({ x: 0.55, y: 5 }, FWD_UP, 1, 0, 1.2, Array(300).fill(0.016))
    expect(cozinha.y).toBeLessThan(3.0)
  })

  it('T17b: batentes são sólidos — corpo que não cabe pelo canto da porta não passa', () => {
    // Porta de x 1,95 a 2,75: centro a 0,1 m do batente não passa (raio 0,2).
    const end = hold({ x: 2.05, y: 6.5 }, FWD_DOWN, 1, 0, 1.2, Array(100).fill(0.016))
    // Desliza para dentro do vão ou fica parado antes da parede, mas nunca atravessa o batente.
    expect(walkBlocked(p, end)).toBe(false)
    if (end.y > 7.25) expect(end.x).toBeGreaterThanOrEqual(1.95 + WALK_RADIUS - 1e-6)
  })

  it('T18: janela não dá passagem, nem correndo', () => {
    const end = hold({ x: 1.1, y: 1.5 }, FWD_UP, 1, 0, 50, Array(60).fill(0.1))
    expect(end.y).toBeGreaterThan(0)
  })

  it('T19: deslocamentos muito rápidos (10 m num único quadro) não atravessam paredes', () => {
    const end = walkStep(p, { x: 1.5, y: 5.3 }, { x: 1.5, y: 15.3 })
    expect(end.y).toBeLessThanOrEqual(7.25 - WALK_RADIUS + 1e-6)
    const diag = walkStep(p, { x: 1.5, y: 5.3 }, { x: 11.5, y: 15.3 })
    expect(diag.x).toBeLessThan(3)
    expect(diag.y).toBeLessThan(7.25)
  })

  it('diagonal não é mais rápida e desliza ao longo da parede', () => {
    const a = walkCommand(p, { x: 1.5, y: 5.3 }, FWD_DOWN, 1, 1, 0.3)
    expect(Math.hypot(a.x - 1.5, a.y - 5.3)).toBeCloseTo(0.3, 5)
    const slide = hold({ x: 2.0, y: 5.0 }, { x: Math.SQRT1_2, y: -Math.SQRT1_2 }, 1, 0, 1.2, Array(60).fill(0.016))
    expect(slide.x).toBeLessThanOrEqual(3 - WALK_RADIUS + 1e-6)
    expect(slide.y).toBeLessThan(4.6)
  })

  it('recupera posição inválida (dentro de uma parede): só deixa sair, nunca atravessar', () => {
    const inside = { x: 1.5, y: 7.325 } // em cima do eixo da fachada
    expect(walkBlocked(p, inside)).toBe(true)
    // Tentar ir para fora da casa a partir de dentro da parede não passa para o outro lado.
    const out = walkStep(p, inside, { x: 1.5, y: 7.27 })
    const back = walkStep(p, { x: 1.5, y: 7.2 }, { x: 1.5, y: 7.1 })
    expect(back.y).toBeLessThan(7.2)
    expect(out.y).toBeLessThanOrEqual(7.27)
    const free = resolvePosition(p, inside)
    expect(walkBlocked(p, free)).toBe(false)
    expect(Math.hypot(free.x - inside.x, free.y - inside.y)).toBeLessThan(0.5)
  })

  it('parede deslocada para cima de quem caminha: resolvePosition encontra ponto livre', () => {
    const w = p.walls.find((x) => x.name.startsWith('Fachada'))!
    const moved = updateWall(p, w.id, { start: { x: w.start.x, y: 5.3 }, end: { x: w.end.x, y: 5.3 } })
    const free = resolvePosition(moved, { x: 1.5, y: 5.3 })
    expect(walkBlocked(moved, free)).toBe(false)
  })

  it('móveis (opcional) bloqueiam usando as dimensões cadastradas; sem a opção, só paredes', () => {
    const mesa = p.items.find((i) => i.catalogId === 'mesa_jantar')!
    expect([mesa.width, mesa.depth]).toEqual([1.3, 0.8])
    const at = mesa.position
    expect(walkBlocked(p, at, WALK_RADIUS, { items: true })).toBe(true)
    // Aproximando-se da mesa pelo lado: para a um raio da borda.
    const start = { x: at.x, y: at.y + 1.2 }
    const end = walkStep(p, start, { x: at.x, y: at.y }, { items: true })
    expect(end.y).toBeGreaterThan(at.y)
    expect(walkBlocked(p, end, WALK_RADIUS, { items: true })).toBe(false)
  })
})

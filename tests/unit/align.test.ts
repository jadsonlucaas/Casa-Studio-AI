import { describe, expect, it } from 'vitest'
import { createResidenceProject } from '../../src/domain/seed'
import { alignHouse } from '../../src/domain/align'
import { makeOpening, makeWall } from '../../src/domain/factory'
import { addOpening, addWall } from '../../src/domain/operations'
import type { Point, Project, Wall } from '../../src/domain/schema'

const pt = (x: number, y: number): Point => ({ x, y })

function withWalls(p: Project, segs: [Point, Point][]): { p: Project; ids: string[] } {
  const ids: string[] = []
  for (const [start, end] of segs) {
    const w = makeWall({ floorId: p.floors[0].id, start, end, thickness: 0.15, height: 2.6, status: 'planejado' })
    ids.push(w.id)
    p = addWall(p, w)
  }
  return { p, ids }
}
const wall = (p: Project, id: string) => p.walls.find((w) => w.id === id)!
const isAxisAligned = (w: Wall) => Math.abs(w.start.x - w.end.x) < 1e-9 || Math.abs(w.start.y - w.end.y) < 1e-9

/** Anexo desenhado à mão à esquerda da casa, com pequenos desvios (como no print do usuário). */
function annex() {
  return withWalls(createResidenceProject(), [
    [pt(-3.22, -0.06), pt(-0.11, -0.09)], // topo: levemente inclinado e curto
    [pt(-3.2, -0.04), pt(-3.17, 7.31)], // lateral esquerda: inclinada
    [pt(-3.19, 7.34), pt(-0.18, 7.31)], // fundo (frente): desalinhado com a fachada
    [pt(-3.15, 1.98), pt(-0.12, 2.02)], // divisória do anexo
  ])
}

describe('Alinhar casa', () => {
  it('não altera as paredes da residência (medidas confirmadas) nem os móveis', () => {
    const { p } = annex()
    const r = alignHouse(p)
    const before = p.walls.filter((w) => w.source === 'informado_usuario')
    for (const w of before) expect(wall(r.project, w.id)).toEqual(w)
    expect(r.project.items).toEqual(p.items)
    expect(r.project.rooms).toEqual(p.rooms)
  })

  it('endireita, alinha com a casa e fecha os cantos', () => {
    const { p, ids } = annex()
    const r = alignHouse(p)
    expect(r.changedWallIds.sort()).toEqual([...ids].sort())
    const [top, left, bottom, mid] = ids.map((id) => wall(r.project, id))
    for (const w of [top, left, bottom, mid]) expect(isAxisAligned(w)).toBe(true)
    // Topo na mesma linha da parede de fundo da cozinha e emendado na ponta dela.
    expect(top.start.y).toBe(-0.075)
    expect(top.end).toEqual(pt(-0.15, -0.075))
    // Frente na mesma linha da fachada e emendada nela.
    expect(bottom.start.y).toBe(7.325)
    expect(bottom.end.x).toBe(-0.15)
    // Lateral esquerda termina nas faces das paredes de cima e de baixo...
    expect(left.start.y).toBe(0)
    expect(left.end.y).toBe(7.25)
    // ...e as horizontais avançam até a face externa dela (canto fechado, sem fresta).
    expect(top.start.x).toBeCloseTo(left.start.x - 0.075, 6)
    expect(bottom.start.x).toBeCloseTo(left.start.x - 0.075, 6)
    // Divisória interna encosta nas faces das laterais ("T").
    expect(mid.start.x).toBeCloseTo(left.start.x + 0.075, 6)
    expect(mid.end.x).toBe(-0.15)
  })

  it('é idempotente: alinhar de novo não muda nada', () => {
    const { p } = annex()
    const once = alignHouse(p).project
    const twice = alignHouse(once)
    expect(twice.changedWallIds).toEqual([])
    expect(twice.project).toBe(once)
  })

  it('respeita paredes bloqueadas e a estrutura bloqueada', () => {
    const { p, ids } = annex()
    const locked = { ...p, walls: p.walls.map((w) => (w.id === ids[1] ? { ...w, locked: true } : w)) }
    const r = alignHouse(locked)
    expect(wall(r.project, ids[1])).toEqual(wall(locked, ids[1]))
    const all = { ...p, settings: { ...p.settings, structureLocked: true } }
    expect(alignHouse(all).project).toBe(all)
  })

  it('não mexe em paredes inclinadas de propósito', () => {
    const { p, ids } = withWalls(createResidenceProject(), [[pt(-3, -2), pt(-1, -1)]])
    const r = alignHouse(p)
    expect(wall(r.project, ids[0])).toEqual(wall(p, ids[0]))
  })

  it('mantém portas e janelas no mesmo lugar', () => {
    let { p, ids } = annex()
    const op = makeOpening({ wallId: ids[2], kind: 'door', offset: 1.5, width: 0.8 })
    p = addOpening(p, op)
    const w0 = wall(p, ids[2])
    const L0 = Math.hypot(w0.end.x - w0.start.x, w0.end.y - w0.start.y)
    const cx0 = w0.start.x + ((w0.end.x - w0.start.x) * 1.5) / L0
    const r = alignHouse(p)
    const w1 = wall(r.project, ids[2])
    const o1 = r.project.openings.find((o) => o.id === op.id)!
    const dirX = Math.sign(w1.end.x - w1.start.x)
    expect(w1.start.x + dirX * o1.offset).toBeCloseTo(cx0, 2)
  })
})

import { describe, expect, it } from 'vitest'
import { createResidenceProject } from '../../src/domain/seed'
import { resizeRoom, roomRect } from '../../src/domain/roomResize'
import { makeOpening, makeRoom, makeWall } from '../../src/domain/factory'
import { addOpening, addRoom, addWall } from '../../src/domain/operations'
import type { Point, Project } from '../../src/domain/schema'

const pt = (x: number, y: number): Point => ({ x, y })
const rect = (x0: number, y0: number, x1: number, y1: number) => [pt(x0, y0), pt(x1, y0), pt(x1, y1), pt(x0, y1)]

/** Anexo à esquerda da casa (já alinhado) com dois cômodos separados por uma parede. */
function annex() {
  let p = createResidenceProject()
  const fid = p.floors[0].id
  const mk = (name: string, a: Point, b: Point) => {
    const w = makeWall({ floorId: fid, start: a, end: b, thickness: 0.15, height: 2.6, name, status: 'planejado' })
    p = addWall(p, w)
    return w
  }
  const left = mk('Lateral anexo', pt(-3.2, 0), pt(-3.2, 7.25))
  const top = mk('Topo anexo', pt(-3.275, -0.075), pt(-0.15, -0.075))
  const bottom = mk('Frente anexo', pt(-3.275, 7.325), pt(-0.15, 7.325))
  const mid = mk('Divisória anexo', pt(-3.125, 3), pt(-0.15, 3))
  const a = makeRoom({ floorId: fid, name: 'Quarto A', polygon: rect(-3.125, 0, -0.15, 2.925) })
  const b = makeRoom({ floorId: fid, name: 'Quarto B', polygon: rect(-3.125, 3.075, -0.15, 7.25) })
  p = addRoom(addRoom(p, a), b)
  return { p, left, top, bottom, mid, a, b }
}
const W = (p: Project, id: string) => p.walls.find((w) => w.id === id)!
const R = (p: Project, id: string) => roomRect(p.rooms.find((r) => r.id === id)!)!

describe('Definir o tamanho do cômodo', () => {
  it('largura: move a parede livre (a da casa é fixa) e leva junto as paredes e o cômodo vizinho', () => {
    const { p, left, top, bottom, mid, a, b } = annex()
    const r = resizeRoom(p, a.id, { width: 2.5 })
    if (!r.ok) throw new Error(r.reason)
    expect(r.moved).toEqual(['esquerda'])
    expect(R(r.project, a.id).width).toBeCloseTo(2.5, 6)
    expect(R(r.project, a.id).maxX).toBe(-0.15)
    expect(W(r.project, left.id).start.x).toBeCloseTo(-2.725, 6)
    expect(W(r.project, top.id).start.x).toBeCloseTo(-2.8, 6)
    expect(W(r.project, bottom.id).start.x).toBeCloseTo(-2.8, 6)
    expect(W(r.project, mid.id).start.x).toBeCloseTo(-2.65, 6)
    expect(R(r.project, b.id).minX).toBeCloseTo(-2.65, 6)
    // Casa intacta.
    for (const w of p.walls.filter((x) => x.source === 'informado_usuario')) expect(W(r.project, w.id)).toEqual(w)
  })

  it('comprimento: move a divisória e o cômodo do outro lado acompanha', () => {
    const { p, mid, a, b } = annex()
    const r = resizeRoom(p, a.id, { depth: 2.5 })
    if (!r.ok) throw new Error(r.reason)
    expect(r.moved).toEqual(['baixo'])
    expect(R(r.project, a.id).depth).toBeCloseTo(2.5, 6)
    expect(W(r.project, mid.id).start.y).toBeCloseTo(2.575, 6)
    expect(R(r.project, b.id).minY).toBeCloseTo(2.65, 6)
    expect(R(r.project, b.id).maxY).toBe(7.25)
  })

  it('mantém portas no mesmo ponto das paredes que esticam', () => {
    let { p, top, a } = annex()
    const door = makeOpening({ wallId: top.id, kind: 'window', offset: 2.5, width: 1 })
    p = addOpening(p, door)
    const r = resizeRoom(p, a.id, { width: 2.5 })
    if (!r.ok) throw new Error(r.reason)
    const w = W(r.project, top.id)
    const o = r.project.openings.find((x) => x.id === door.id)!
    expect(w.start.x + o.offset).toBeCloseTo(top.start.x + 2.5, 6)
  })

  it('não redimensiona cômodos com medidas confirmadas, bloqueados ou com a estrutura bloqueada', () => {
    const { p, a } = annex()
    const sala = p.rooms.find((r) => r.name.toLowerCase().includes('sala'))!
    const r1 = resizeRoom(p, sala.id, { width: 4 })
    expect(r1.ok).toBe(false)
    const locked = { ...p, rooms: p.rooms.map((r) => (r.id === a.id ? { ...r, locked: true } : r)) }
    expect(resizeRoom(locked, a.id, { width: 2 }).ok).toBe(false)
    const all = { ...p, settings: { ...p.settings, structureLocked: true } }
    expect(resizeRoom(all, a.id, { width: 2 }).ok).toBe(false)
  })

  it('recusa quando os dois lados são fixos', () => {
    const { p, left, a } = annex()
    const locked = { ...p, walls: p.walls.map((w) => (w.id === left.id ? { ...w, locked: true } : w)) }
    const r = resizeRoom(locked, a.id, { width: 2.5 })
    expect(r.ok).toBe(false)
  })

  it('cômodo solto (sem paredes) muda só o desenho', () => {
    let p = createResidenceProject()
    const room = makeRoom({ floorId: p.floors[0].id, name: 'Varanda', polygon: rect(10, 10, 12, 13) })
    p = addRoom(p, room)
    const r = resizeRoom(p, room.id, { width: 3, depth: 2 })
    if (!r.ok) throw new Error(r.reason)
    expect(R(r.project, room.id)).toMatchObject({ minX: 10, minY: 10, width: 3, depth: 2 })
  })
})

describe('Cômodo desenhado à mão (quase retangular)', () => {
  it('reconhece lados até 10 cm fora de esquadro e pontos no meio dos lados', () => {
    const p = createResidenceProject()
    const room = makeRoom({ floorId: p.floors[0].id, name: 'Quarto', polygon: [pt(0, 0), pt(1.5, 0.02), pt(3.18, 0), pt(3.22, 2.86), pt(0.04, 2.81)] })
    const rc = roomRect(room)!
    expect(rc).not.toBeNull()
    expect(rc.exact).toBe(false)
    expect(rc.width).toBeCloseTo(3.18, 2)
    expect(rc.depth).toBeCloseTo(2.835, 3)
  })

  it('recusa formas que não são retângulos', () => {
    const p = createResidenceProject()
    const L = makeRoom({ floorId: p.floors[0].id, name: 'L', polygon: [pt(0, 0), pt(2, 0), pt(2, 1), pt(1, 1), pt(1, 2), pt(0, 2)] })
    expect(roomRect(L)).toBeNull()
    const tri = makeRoom({ floorId: p.floors[0].id, name: 'T', polygon: [pt(0, 0), pt(2, 0), pt(1, 2)] })
    expect(roomRect(tri)).toBeNull()
  })

  it('ao redimensionar, o desenho vira um retângulo exato', () => {
    let p = createResidenceProject()
    const room = makeRoom({ floorId: p.floors[0].id, name: 'Quarto', polygon: [pt(10, 10), pt(13.18, 10), pt(13.22, 12.86), pt(10.04, 12.81)] })
    p = addRoom(p, room)
    const r = resizeRoom(p, room.id, { width: 3 })
    if (!r.ok) throw new Error(r.reason)
    const rc = R(r.project, room.id)
    expect(rc.exact).toBe(true)
    expect(rc.width).toBeCloseTo(3, 6)
  })

  it('pede para alinhar quando a parede do lado está torta', () => {
    let { p, a } = annex()
    const left = p.walls.find((w) => w.name === 'Lateral anexo')!
    p = { ...p, walls: p.walls.map((w) => (w.id === left.id ? { ...w, end: { x: -3.25, y: 7.25 } } : w)) }
    const locked = { ...p, walls: p.walls.map((w) => w) }
    const r = resizeRoom(locked, a.id, { width: 2.5 })
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toContain('Alinhar casa')
  })
})

describe('Só o desenho do cômodo', () => {
  it('com withWalls=false muda apenas o cômodo, sem mexer em paredes nem vizinhos', () => {
    const { p, a, b } = annex()
    const r = resizeRoom(p, a.id, { width: 2.5 }, undefined, { withWalls: false })
    if (!r.ok) throw new Error(r.reason)
    expect(r.project.walls).toEqual(p.walls)
    expect(r.project.rooms.find((x) => x.id === b.id)).toEqual(p.rooms.find((x) => x.id === b.id))
    expect(R(r.project, a.id).width).toBeCloseTo(2.5, 6)
    expect(R(r.project, a.id).maxX).toBe(-0.15)
  })
})

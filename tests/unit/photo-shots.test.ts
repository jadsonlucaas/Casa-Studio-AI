import { describe, expect, it } from 'vitest'
import { distance, itemWorldFootprint, pointInPolygon, pointToSegmentDistance } from '../../src/domain/geometry'
import { interiorShots, PHOTO_EYE, planBounds, roomShots } from '../../src/domain/photoShots'
import { createResidenceProject } from '../../src/domain/seed'

const p = createResidenceProject()

describe('Tirar fotos: posições de câmera', () => {
  it('fotografa todos os ambientes, cada um de vários ângulos', () => {
    const shots = interiorShots(p)
    for (const room of p.rooms) {
      const own = shots.filter((s) => s.roomId === room.id)
      expect(own.length).toBeGreaterThanOrEqual(4)
      expect(own.length).toBeLessThanOrEqual(6)
      expect(own.map((s) => s.index)).toEqual(own.map((_, i) => i + 1))
      own.forEach((a, i) => own.slice(i + 1).forEach((b) => expect(distance(a.position, b.position)).toBeGreaterThanOrEqual(0.4)))
    }
    expect(new Set(shots.map((s) => s.id)).size).toBe(shots.length)
  })

  it('a câmera fica dentro do ambiente, fora de paredes e de móveis altos', () => {
    for (const s of interiorShots(p)) {
      const room = p.rooms.find((r) => r.id === s.roomId)!
      expect(pointInPolygon(s.position, room.polygon)).toBe(true)
      for (const w of p.walls) expect(pointToSegmentDistance(s.position, w.start, w.end)).toBeGreaterThan(w.thickness / 2)
      for (const i of p.items) if (i.elevation < PHOTO_EYE && i.elevation + i.height > PHOTO_EYE) expect(pointInPolygon(s.position, itemWorldFootprint(i))).toBe(false)
    }
  })

  it('desvia de um armário alto encostado no canto', () => {
    const room = p.rooms[0]
    const free = roomShots({ ...p, items: [] }, room)
    const corner = free[0].position
    const tall = { ...p.items.find((i) => !i.sofa)!, position: corner, rotation: 0, width: 0.8, depth: 0.8, height: 2.2, elevation: 0, visible: true }
    const shots = roomShots({ ...p, items: [tall] }, room)
    expect(shots.length).toBeGreaterThanOrEqual(3)
    for (const s of shots) expect(pointInPolygon(s.position, itemWorldFootprint(tall))).toBe(false)
  })

  it('em ambiente em "L" olha para um ponto dentro dele; ambiente oculto ou minúsculo não gera foto', () => {
    const L = { ...p.rooms[0], polygon: [{ x: 0, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 6 }, { x: 0, y: 6 }] }
    const own = roomShots({ ...p, walls: [], items: [], rooms: [L] }, L)
    expect(own.length).toBeGreaterThanOrEqual(3)
    expect(pointInPolygon(own[0].target, L.polygon)).toBe(true)
    expect(interiorShots({ ...p, rooms: p.rooms.map((r) => ({ ...r, visible: false })) })).toEqual([])
    const tiny = { ...L, polygon: [{ x: 0, y: 0 }, { x: 0.2, y: 0 }, { x: 0.2, y: 0.2 }, { x: 0, y: 0.2 }] }
    expect(roomShots({ ...p, walls: [], items: [], rooms: [tiny] }, tiny).length).toBeLessThanOrEqual(1)
  })

  it('a planta 2D enquadra paredes e o giro das portas; projeto vazio não tem planta', () => {
    const b = planBounds(p)!
    for (const w of p.walls) for (const q of [w.start, w.end]) expect(q.x >= b.minX && q.x <= b.maxX && q.y >= b.minY && q.y <= b.maxY).toBe(true)
    const wall = { ...p.walls[0], start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.2 }
    const door = { ...p.openings.find((o) => o.kind === 'door')!, wallId: wall.id, offset: 2, width: 0.8, visible: true }
    const one = { ...p, walls: [wall], rooms: [], items: [], measurements: [] }
    // Na tela, "left" abre para cima (y negativo) numa parede da esquerda para a direita.
    expect(planBounds({ ...one, openings: [{ ...door, swing: 'left' }] })!.minY).toBeCloseTo(-0.9)
    expect(planBounds({ ...one, openings: [{ ...door, swing: 'right' }] })!.maxY).toBeCloseTo(0.9)
    expect(planBounds({ ...one, walls: [], openings: [] })).toBeNull()
  })
})

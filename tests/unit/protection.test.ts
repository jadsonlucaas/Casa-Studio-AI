/**
 * Proteção estrutural na CAMADA DE DOMÍNIO: chamadas diretas (sem interface) não podem alterar
 * elementos bloqueados nem a estrutura bloqueada, a não ser com autorização explícita.
 */
import { describe, expect, it } from 'vitest'
import { createResidenceProject } from '../../src/domain/seed'
import {
  addOpening,
  addRoom,
  addWall,
  alignItems,
  authorizeStructuralChange,
  duplicateEntities,
  removeEntities,
  setWallLength,
  updateItem,
  updateOpening,
  updateRoom,
  updateWall,
} from '../../src/domain/operations'
import { makeOpening, makeWall } from '../../src/domain/factory'
import type { Project } from '../../src/domain/schema'

function locked(): Project {
  const p = createResidenceProject()
  return { ...p, settings: { ...p.settings, structureLocked: true } }
}

describe('Proteção estrutural no domínio', () => {
  it('T13: parede com estrutura bloqueada não é alterada por chamada direta ao domínio', () => {
    const p = locked()
    const w = p.walls[0]
    expect(updateWall(p, w.id, { start: { x: 9, y: 9 } })).toBe(p)
    expect(updateWall(p, w.id, { thickness: 0.3 })).toBe(p)
    expect(setWallLength(p, w.id, 10)).toBe(p)
    expect(removeEntities(p, [{ type: 'wall', id: w.id }])).toBe(p)
    expect(addWall(p, makeWall({ floorId: p.floors[0].id, start: { x: 0, y: 0 }, end: { x: 1, y: 0 }, thickness: 0.15, height: 2.6 }))).toBe(p)
    expect(addRoom(p, { ...p.rooms[0], id: 'room_novo' })).toBe(p)
    expect(updateRoom(p, p.rooms[0].id, { polygon: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] })).toBe(p)
    expect(duplicateEntities(p, [{ type: 'wall', id: w.id }]).project).toBe(p)
  })

  it('T13b: parede bloqueada individualmente também protege suas aberturas', () => {
    let p = createResidenceProject()
    const o = p.openings[0]
    p = updateWall(p, o.wallId, { locked: true })
    expect(updateWall(p, o.wallId, { height: 3 })).toBe(p)
    expect(updateOpening(p, o.id, { offset: o.offset + 0.3 })).toBe(p)
    expect(removeEntities(p, [{ type: 'opening', id: o.id }])).toBe(p)
    expect(addOpening(p, makeOpening({ kind: 'window', wallId: o.wallId, offset: 0.5 }))).toBe(p)
  })

  it('T14: móvel bloqueado não é movido, redimensionado, alinhado nem excluído pelo domínio', () => {
    let p = createResidenceProject()
    const it0 = p.items[0]
    p = updateItem(p, it0.id, { locked: true })
    expect(updateItem(p, it0.id, { position: { x: 5, y: 5 } })).toBe(p)
    expect(updateItem(p, it0.id, { width: 9 })).toBe(p)
    expect(updateItem(p, it0.id, { rotation: 90 })).toBe(p)
    expect(removeEntities(p, [{ type: 'item', id: it0.id }])).toBe(p)
    const other = p.items[1]
    const aligned = alignItems(p, [other.id, it0.id], 'left')
    expect(aligned.items.find((i) => i.id === it0.id)).toEqual(p.items.find((i) => i.id === it0.id))
  })

  it('campos de controle (bloqueio, visibilidade, situação) continuam alteráveis em elemento bloqueado', () => {
    const p = locked()
    const w = p.walls[0]
    const unlocked = updateWall(p, w.id, { locked: true })
    expect(unlocked.walls[0].locked).toBe(true)
    expect(updateWall(p, w.id, { visible: false }).walls[0].visible).toBe(false)
    // Mas não em conjunto com geometria.
    expect(updateWall(p, w.id, { visible: false, thickness: 0.5 })).toBe(p)
  })

  it('operações em lote removem só o que é permitido', () => {
    let p = createResidenceProject()
    const [a, b] = p.items
    p = updateItem(p, a.id, { locked: true })
    const next = removeEntities(p, [
      { type: 'item', id: a.id },
      { type: 'item', id: b.id },
    ])
    expect(next.items.some((i) => i.id === a.id)).toBe(true)
    expect(next.items.some((i) => i.id === b.id)).toBe(false)
  })

  it('atualização não troca o identificador nem o tipo do elemento', () => {
    const p = createResidenceProject()
    const it0 = p.items[0]
    const next = updateItem(p, it0.id, { id: 'outro', type: 'wall', width: 1.23 } as never)
    expect(next.items[0].id).toBe(it0.id)
    expect(next.items[0].type).toBe('item')
    expect(next.items[0].width).toBe(1.23)
  })

  it('procedimento autorizado e explícito consegue alterar estrutura protegida', () => {
    const p = locked()
    const w = p.walls[0]
    const auth = authorizeStructuralChange('restauração de backup confirmada pelo proprietário')
    const next = updateWall(p, w.id, { thickness: 0.2 }, { override: auth })
    expect(next.walls[0].thickness).toBe(0.2)
    // Objeto com o mesmo formato, mas sem a marca interna, não autoriza.
    const fake = { reason: 'falso' } as never
    expect(updateWall(p, w.id, { thickness: 0.2 }, { override: fake })).toBe(p)
    expect(() => authorizeStructuralChange('  ')).toThrow()
  })
})

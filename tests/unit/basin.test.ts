import { describe, expect, it } from 'vitest'
import { basinPlacement, counterCutouts, counterTop, pickCounterForBasin, seatBasinPatch } from '../../src/domain/basin'
import { emptyProject, makeItemFromCatalog } from '../../src/domain/factory'
import { pointInPolygon, itemWorldFootprint } from '../../src/domain/geometry'
import type { Item } from '../../src/domain/schema'

const L = { layout: 'L' as const, returnLength: 1.8, returnWidth: 0.6, side: 'direita' as const }

function bancadaL(over: Partial<Item> = {}): Item {
  return { ...makeItemFromCatalog('bancada', 'f1', { x: 2, y: 1 }), width: 2.4, depth: 0.6, finish: { ...makeItemFromCatalog('bancada', 'f1', { x: 0, y: 0 }).finish, materialId: 'movel_marmore' }, counter: L, ...over }
}

describe('Cuba de embutir na bancada', () => {
  it('existe na biblioteca com base no tampo padrão da bancada (0,85 + 0,05)', () => {
    const c = makeItemFromCatalog('cuba', 'f1', { x: 0, y: 0 })
    expect(c.name).toBe('Cuba de embutir')
    expect(c.elevation).toBeCloseTo(counterTop(makeItemFromCatalog('bancada', 'f1', { x: 0, y: 0 })), 9)
  })

  it('é inserida no centro do tampo principal da bancada em L, no nível do tampo', () => {
    const b = bancadaL()
    const cuba = makeItemFromCatalog('cuba', 'f1', { x: 0, y: 0 })
    const pl = basinPlacement(b, cuba)
    expect(pl.elevation).toBeCloseTo(0.9, 9)
    expect(pl.rotation).toBe(b.rotation)
    // Centro do lado principal (encostado no fundo): x = centro da bancada, y = fundo + 0,30.
    const D = 1.8
    expect(pl.position.x).toBeCloseTo(2, 6)
    expect(pl.position.y).toBeCloseTo(1 - D / 2 + 0.3, 6)
    expect(pointInPolygon(pl.position, itemWorldFootprint(b))).toBe(true)
  })

  it('acompanha a rotação da bancada', () => {
    const b = bancadaL({ rotation: 90 })
    const pl = basinPlacement(b, makeItemFromCatalog('cuba', 'f1', { x: 0, y: 0 }))
    expect(pl.rotation).toBe(90)
    expect(pointInPolygon(pl.position, itemWorldFootprint(b))).toBe(true)
  })

  it('arrastada para o retorno do L continua assentada; fora da bancada não muda', () => {
    const b = bancadaL({ elevation: 0.8, height: 0.04 })
    const cuba = { ...makeItemFromCatalog('cuba', 'f1', { x: 2 + 0.9, y: 1 + 0.6 }), elevation: 0.9 }
    expect(seatBasinPatch([b, cuba], cuba)).toEqual({ elevation: 0.84 })
    const fora = { ...cuba, position: { x: 10, y: 10 } }
    expect(seatBasinPatch([b, fora], fora)).toBeNull()
  })

  it('fura o tampo só onde há cuba no nível do tampo', () => {
    const b = bancadaL()
    const cuba = { ...makeItemFromCatalog('cuba', 'f1', { x: 0, y: 0 }), ...basinPlacement(b, makeItemFromCatalog('cuba', 'f1', { x: 0, y: 0 })) }
    const holes = counterCutouts(b, [b, cuba])
    expect(holes).toHaveLength(1)
    expect(holes[0]).toHaveLength(4)
    // Cuba erguida (não apoiada) não fura.
    expect(counterCutouts(b, [b, { ...cuba, elevation: 1.2 }])).toHaveLength(0)
    // Cuba saindo pela borda não fura.
    expect(counterCutouts(b, [b, { ...cuba, position: { x: 2 + 1.2, y: cuba.position.y } }])).toHaveLength(0)
  })

  it('escolhe a bancada selecionada; sem seleção, a última cadastrada', () => {
    const a = bancadaL()
    const b2 = { ...bancadaL(), id: 'b2', position: { x: 8, y: 8 } }
    const p = { ...emptyProject('t'), items: [a, b2] }
    expect(pickCounterForBasin(p, [a.id], { x: 50, y: 50 })?.id).toBe(a.id)
    expect(pickCounterForBasin(p, [], { x: 50, y: 50 })?.id).toBe('b2')
    expect(pickCounterForBasin(p, [], { x: 2, y: 0.5 })?.id).toBe(a.id)
    expect(pickCounterForBasin({ ...p, items: [] }, [], { x: 0, y: 0 })).toBeUndefined()
  })
})

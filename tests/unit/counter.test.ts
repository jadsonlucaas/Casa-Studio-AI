import { describe, expect, it } from 'vitest'
import { makeItemFromCatalog } from '../../src/domain/factory'
import { itemFootprintDepth, itemLocalFootprint, polygonArea } from '../../src/domain/geometry'
import { getMaterial } from '../../src/domain/materials'
import { ItemSchema, type Item } from '../../src/domain/schema'

function bancada(): Item {
  return makeItemFromCatalog('bancada', 'f1', { x: 0, y: 0 })
}

describe('Bancada com opção em L', () => {
  it('continua se chamando "Bancada" e nasce reta', () => {
    const b = bancada()
    expect(b.name).toBe('Bancada')
    expect(b.counter).toBeUndefined()
    expect(itemLocalFootprint(b)).toHaveLength(4)
  })

  it('em L: contorno com 6 vértices e área = principal + retorno', () => {
    const b = { ...bancada(), width: 2.4, depth: 0.6, counter: { layout: 'L' as const, returnLength: 1.8, returnWidth: 0.6, side: 'direita' as const } }
    expect(ItemSchema.safeParse(b).success).toBe(true)
    expect(itemFootprintDepth(b)).toBeCloseTo(1.8, 9)
    const fp = itemLocalFootprint(b)
    expect(fp).toHaveLength(6)
    expect(Math.abs(polygonArea(fp))).toBeCloseTo(2.4 * 0.6 + 0.6 * (1.8 - 0.6), 9)
    // Retorno do lado direito (+X).
    expect(Math.max(...fp.filter((p) => p.y > 0.5).map((p) => p.x))).toBeCloseTo(1.2, 9)
  })

  it('lado esquerdo espelha o retorno', () => {
    const b = { ...bancada(), width: 2.4, depth: 0.6, counter: { layout: 'L' as const, returnLength: 1.8, returnWidth: 0.6, side: 'esquerda' as const } }
    const fp = itemLocalFootprint(b)
    expect(Math.min(...fp.filter((p) => p.y > 0.5).map((p) => p.x))).toBeCloseTo(-1.2, 9)
  })

  it('retorno menor que a profundidade volta a ser reta', () => {
    const b = { ...bancada(), depth: 0.6, counter: { layout: 'L' as const, returnLength: 0.5, returnWidth: 0.6, side: 'direita' as const } }
    expect(itemLocalFootprint(b)).toHaveLength(4)
  })

  it('tem mármore e granito no catálogo de materiais', () => {
    expect(getMaterial('movel_marmore')?.name).toBe('Mármore')
    expect(getMaterial('movel_granito')?.name).toBe('Granito')
  })
})

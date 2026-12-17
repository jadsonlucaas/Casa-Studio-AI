import { describe, expect, it } from 'vitest'
import { DIM_MAX, FALLBACK_CATALOG_ID, PHOTO_CATALOG, draftToItem, guessToDraft, photoOptions, type FurnitureGuess } from '../../src/domain/photoFurniture'
import { ItemSchema, isProvisional } from '../../src/domain/schema'
import { createResidenceProject, CONFIRMED } from '../../src/domain/seed'
import { addItem } from '../../src/domain/operations'

const base: FurnitureGuess = {
  found: true,
  catalogId: 'sofa_chaise',
  name: 'Sofá cinza com chaise',
  width: 2.35,
  depth: 0.92,
  height: 0.88,
  color: '#7A7A7A',
  accentColor: '#3b2a1a',
  materialId: 'movel_tecido',
  finishLabel: 'tecido linho, pés de madeira',
  sofaType: 'chaise',
  seats: 3,
  chaiseSide: 'esquerda',
  confidence: 'media',
  notes: 'Largura estimada pela porta ao lado.',
}

describe('Móvel a partir de fotografia', () => {
  it('só oferece à IA tipos de móvel (nunca estrutura da casa) e materiais de móvel', () => {
    const o = photoOptions()
    expect(o.catalog.some((c) => c.id === 'pilar')).toBe(false)
    expect(PHOTO_CATALOG.every((c) => c.kind !== 'structural')).toBe(true)
    expect(o.materials.every((m) => m.id.startsWith('movel_'))).toBe(true)
  })

  it('converte a estimativa num rascunho com medidas, cores e parâmetros de sofá', () => {
    const d = guessToDraft(base)
    expect(d).toMatchObject({ catalogId: 'sofa_chaise', width: 2.35, depth: 0.92, height: 0.88, color: '#7a7a7a', accentColor: '#3b2a1a', status: 'planejado', replaced: [] })
    expect(d.sofa).toMatchObject({ sofaType: 'chaise', seats: 3, chaiseSide: 'esquerda', closedDepth: 0.92 })
  })

  it('troca medidas impossíveis pela medida típica e avisa quais foram trocadas', () => {
    const d = guessToDraft({ ...base, width: 40, height: -1 })
    const entry = PHOTO_CATALOG.find((c) => c.id === 'sofa_chaise')!
    expect(d.width).toBe(entry.width)
    expect(d.height).toBe(entry.height)
    expect(d.depth).toBe(0.92)
    expect(d.replaced).toEqual(['width', 'height'])
    expect(d.width).toBeLessThanOrEqual(DIM_MAX)
  })

  it('ignora ids desconhecidos e cores inválidas (usa móvel personalizado e cor do catálogo)', () => {
    const d = guessToDraft({ ...base, catalogId: 'pilar', materialId: 'parede_pintura_fosca', color: 'red', accentColor: '' })
    expect(d.catalogId).toBe(FALLBACK_CATALOG_ID)
    expect(d.materialId).toBe('movel_mdf')
    expect(d.color).toMatch(/^#[0-9a-f]{6}$/)
    expect(d.accentColor).toBeUndefined()
    expect(d.sofa).toBeUndefined()
  })

  it('rejeita respostas fora do formato', () => {
    expect(() => guessToDraft({ foo: 1 })).toThrow()
    expect(() => guessToDraft({ ...base, confidence: 'certeza' })).toThrow()
  })

  it('cria um item marcado como estimado, de origem fotografia, sem alterar medidas confirmadas', () => {
    const p = createResidenceProject()
    const d = guessToDraft(base)
    const item = draftToItem(d, p.floors[0].id, { x: 1, y: 1 }, 'Sala 01')
    expect(ItemSchema.safeParse(item).success).toBe(true)
    expect(item.source).toBe('fotografia')
    expect(item.status).toBe('planejado')
    expect(item.verification.dimensions).toBe('estimado')
    expect(item.verification.position).toBe('estimado')
    expect(item.verification.note).toContain('Sala 01')
    expect(isProvisional(item)).toBe(true)

    const after = addItem(p, item)
    expect(after.items).toHaveLength(p.items.length + 1)
    // Nada do que já existia muda (salas, paredes e a mesa confirmada).
    expect(after.rooms).toEqual(p.rooms)
    expect(after.walls).toEqual(p.walls)
    expect(after.items.slice(0, p.items.length)).toEqual(p.items)
    const mesa = after.items.find((i) => i.width === 1.3 && i.depth === 0.8)
    expect(mesa).toBeDefined() // mesa confirmada 1,30 × 0,80 continua igual
    const sala = after.rooms.find((r) => r.name === 'Sala')!
    expect(sala.polygon).toEqual(p.rooms.find((r) => r.name === 'Sala')!.polygon)
    expect(CONFIRMED.salaLength).toBe(3.8)
  })
})

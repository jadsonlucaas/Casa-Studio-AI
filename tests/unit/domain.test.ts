import { describe, expect, it } from 'vitest'
import { createResidenceProject, CONFIRMED, RESIDENCE_NAME } from '../../src/domain/seed'
import {
  itemDistance,
  itemWallClearances,
  itemWorldFootprint,
  polygonArea,
  polygonPerimeter,
  roomStats,
  unionArea,
  wallLength,
  wallSolidPieces,
} from '../../src/domain/geometry'
import { formatLength, fromUnit, parseNumber, toUnit } from '../../src/domain/units'
import { ProjectSchema, isProvisional } from '../../src/domain/schema'
import { migrateAndValidate, ProjectValidationError } from '../../src/domain/migrations'
import { makeItemFromCatalog } from '../../src/domain/factory'
import { duplicateEntities, removeEntities, setWallLength, updateItem, alignItems, isEditable } from '../../src/domain/operations'

describe('Projeto inicial — Minha Residência', () => {
  const p = createResidenceProject()

  it('tem o nome correto e é válido no esquema', () => {
    expect(p.name).toBe(RESIDENCE_NAME)
    expect(ProjectSchema.safeParse(p).success).toBe(true)
  })

  it('respeita as medidas internas confirmadas (sala 3,00×3,80; cozinha 3,00×3,30)', () => {
    const sala = p.rooms.find((r) => r.name === 'Sala')!
    const coz = p.rooms.find((r) => r.name === 'Cozinha')!
    expect(polygonArea(sala.polygon)).toBeCloseTo(11.4, 6)
    expect(polygonArea(coz.polygon)).toBeCloseTo(9.9, 6)
    expect(polygonArea(sala.polygon) + polygonArea(coz.polygon)).toBeCloseTo(21.3, 6)
    expect(polygonPerimeter(sala.polygon)).toBeCloseTo(2 * (3 + 3.8), 6)
    const xs = sala.polygon.map((q) => q.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(CONFIRMED.width, 9)
  })

  it('sala fica abaixo (frente) e cozinha acima, alinhadas', () => {
    const sala = p.rooms.find((r) => r.name === 'Sala')!
    const coz = p.rooms.find((r) => r.name === 'Cozinha')!
    const minY = (r: typeof sala) => Math.min(...r.polygon.map((q) => q.y))
    expect(minY(sala)).toBeGreaterThan(minY(coz))
    expect(Math.min(...sala.polygon.map((q) => q.x))).toBe(Math.min(...coz.polygon.map((q) => q.x)))
  })

  it('mesa de jantar com 1,30 × 0,80 confirmados e altura pendente', () => {
    const mesa = p.items.find((i) => i.name === 'Mesa de jantar')!
    expect(mesa.width).toBe(1.3)
    expect(mesa.depth).toBe(0.8)
    expect(mesa.verification.pendingFields).toContain('height')
    expect(mesa.status).toBe('existente')
  })

  it('sofá em L é PLANEJADO com 1,95 × 1,00 e chaise 1,55', () => {
    const sofa = p.items.find((i) => i.sofa?.sofaType === 'L')!
    expect(sofa.status).toBe('planejado')
    expect(sofa.width).toBe(1.95)
    expect(sofa.depth).toBe(1.0)
    expect(sofa.sofa!.chaiseLength).toBe(1.55)
  })

  it('espessura das paredes e pé-direito estão marcados como provisórios', () => {
    for (const w of p.walls) {
      expect(isProvisional(w)).toBe(true)
      expect(w.verification.pendingFields).toEqual(expect.arrayContaining(['thickness', 'height']))
    }
    expect(p.floors[0].ceilingHeightConfirmation).toBe('estimado')
  })

  it('não cria elementos inexistentes: 2 ambientes, 5 aberturas descritas, nenhum móvel de quarto/banheiro', () => {
    expect(p.rooms).toHaveLength(2)
    expect(p.openings.map((o) => o.kind).sort()).toEqual(['door', 'door', 'opening', 'window', 'window'])
    expect(p.items.some((i) => ['cama_casal', 'vaso', 'mesa_centro', 'sofa_retratil'].includes(i.catalogId))).toBe(false)
    expect(p.items.filter((i) => i.catalogId === 'cadeira')).toHaveLength(2)
  })

  it('itens sem medida informada estão marcados como provisórios', () => {
    const geladeira = p.items.find((i) => i.catalogId === 'geladeira')!
    expect(isProvisional(geladeira)).toBe(true)
    const estante = p.items.find((i) => i.catalogId === 'estante')!
    expect(estante.verification.dimensions).toBe('pendente')
  })

  it('todos os móveis do piso estão dentro dos ambientes', () => {
    for (const it of p.items) {
      const inside = p.rooms.some((r) => {
        const b = r.polygon
        const minX = Math.min(...b.map((q) => q.x)) - 1e-6
        const maxX = Math.max(...b.map((q) => q.x)) + 1e-6
        const minY = Math.min(...b.map((q) => q.y)) - 1e-6
        const maxY = Math.max(...b.map((q) => q.y)) + 1e-6
        return itemWorldFootprint(it).every((q) => q.x >= minX && q.x <= maxX && q.y >= minY && q.y <= maxY)
      })
      expect(inside, it.name).toBe(true)
    }
  })
})

describe('Geometria e medidas', () => {
  it('área ocupada usa união (sem dupla contagem)', () => {
    const a = [
      { x: 0, y: 0 },
      { x: 2, y: 0 },
      { x: 2, y: 1 },
      { x: 0, y: 1 },
    ]
    const b = [
      { x: 1, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 1 },
      { x: 1, y: 1 },
    ]
    expect(unionArea([a, b])).toBeCloseTo(3, 9)
  })

  it('rotação de 90° troca largura e profundidade na planta', () => {
    const it = makeItemFromCatalog('mesa_jantar', 'f', { x: 1, y: 1 }, { width: 1.3, depth: 0.8, rotation: 90 })
    const fp = itemWorldFootprint(it)
    const xs = fp.map((q) => q.x)
    const ys = fp.map((q) => q.y)
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(0.8, 9)
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(1.3, 9)
  })

  it('footprint do sofá em L tem área = corpo + chaise', () => {
    const s = makeItemFromCatalog('sofa_l', 'f', { x: 0, y: 0 })
    const area = polygonArea(itemWorldFootprint(s))
    const chaiseW = Math.max(0.6, 1.95 / 3)
    expect(area).toBeCloseTo(1.95 * 1.0 + chaiseW * 0.55, 6)
  })

  it('sofá retrátil aumenta a profundidade quando aberto', () => {
    const s = makeItemFromCatalog('sofa_retratil', 'f', { x: 0, y: 0 })
    const closed = polygonArea(itemWorldFootprint(s))
    const open = polygonArea(itemWorldFootprint({ ...s, sofa: { ...s.sofa!, retractState: 'aberto' } }))
    expect(open / closed).toBeCloseTo(1.6 / 1.0, 6)
  })

  it('distância entre objetos e até paredes', () => {
    const p = createResidenceProject()
    const a = makeItemFromCatalog('mesa_lateral', 'f', { x: 1, y: 5 }, { width: 0.4, depth: 0.4 })
    const b = makeItemFromCatalog('mesa_lateral', 'f', { x: 2, y: 5 }, { width: 0.4, depth: 0.4 })
    expect(itemDistance(a, b)).toBeCloseTo(0.6, 9)
    const cl = itemWallClearances(a, p.walls)
    expect(cl.find((c) => c.dir === 'left')!.distance).toBeCloseTo(0.8, 6) // face interna em x=0
    expect(cl.find((c) => c.dir === 'right')!.distance).toBeCloseTo(1.8, 6)
  })

  it('estatísticas do ambiente: área ocupada + livre = área total', () => {
    const p = createResidenceProject()
    const sala = p.rooms.find((r) => r.name === 'Sala')!
    const st = roomStats(sala, p.items)
    expect(st.area).toBeCloseTo(11.4, 6)
    expect(st.occupied).toBeGreaterThan(0)
    expect(st.occupied + st.free).toBeCloseTo(11.4, 6)
  })

  it('parede com aberturas é dividida em peças sólidas corretas', () => {
    const p = createResidenceProject()
    const fachada = p.walls.find((w) => w.name.startsWith('Fachada'))!
    const pieces = wallSolidPieces(fachada, p.openings)
    const solidArea = pieces.reduce((s, q) => s + (q.u1 - q.u0) * (q.v1 - q.v0), 0)
    const ops = p.openings.filter((o) => o.wallId === fachada.id)
    const holes = ops.reduce((s, o) => s + o.width * o.height, 0)
    expect(solidArea).toBeCloseTo(wallLength(fachada) * fachada.height - holes, 6)
  })

  it('conversão de unidades e formatação pt-BR', () => {
    expect(toUnit(3, 'cm')).toBe(300)
    expect(fromUnit(1950, 'mm')).toBeCloseTo(1.95, 9)
    expect(formatLength(3, 'm')).toBe('3,00 m')
    expect(formatLength(1.955, 'cm')).toBe('195,5 cm')
    expect(parseNumber('1,95')).toBe(1.95)
    expect(parseNumber('1.95')).toBe(1.95)
    expect(parseNumber('abc')).toBeNull()
  })
})

describe('Operações', () => {
  it('alterar comprimento da parede mantém início e direção', () => {
    const p = createResidenceProject()
    const w = p.walls[0]
    const next = setWallLength(p, w.id, 4)
    const nw = next.walls.find((x) => x.id === w.id)!
    expect(wallLength(nw)).toBeCloseTo(4, 4)
    expect(nw.start).toEqual(w.start)
  })

  it('duplicar e excluir itens', () => {
    const p = createResidenceProject()
    const mesa = p.items.find((i) => i.name === 'Mesa de jantar')!
    const { project, created } = duplicateEntities(p, [{ type: 'item', id: mesa.id }])
    expect(project.items).toHaveLength(p.items.length + 1)
    const copy = project.items.find((i) => i.id === created[0].id)!
    expect(copy.width).toBe(1.3)
    expect(copy.status).toBe('planejado')
    const removed = removeEntities(project, created)
    expect(removed.items).toHaveLength(p.items.length)
  })

  it('excluir parede remove suas aberturas', () => {
    const p = createResidenceProject()
    const fachada = p.walls.find((w) => w.name.startsWith('Fachada'))!
    const next = removeEntities(p, [{ type: 'wall', id: fachada.id }])
    expect(next.openings.some((o) => o.wallId === fachada.id)).toBe(false)
  })

  it('bloqueio global da estrutura impede edição de paredes', () => {
    const p = createResidenceProject()
    const ref = { type: 'wall' as const, id: p.walls[0].id }
    expect(isEditable(p, ref)).toBe(true)
    expect(isEditable({ ...p, settings: { ...p.settings, structureLocked: true } }, ref)).toBe(false)
  })

  it('alinhar itens à esquerda', () => {
    let p = createResidenceProject()
    const a = makeItemFromCatalog('mesa_lateral', p.floors[0].id, { x: 1, y: 5 })
    const b = makeItemFromCatalog('mesa_lateral', p.floors[0].id, { x: 2, y: 6 })
    p = { ...p, items: [...p.items, a, b] }
    p = alignItems(p, [a.id, b.id], 'left')
    expect(p.items.find((i) => i.id === b.id)!.position.x).toBeCloseTo(1, 9)
  })

  it('updateItem altera somente o item alvo', () => {
    const p = createResidenceProject()
    const id = p.items[0].id
    const next = updateItem(p, id, { width: 2 })
    expect(next.items[0].width).toBe(2)
    expect(next.items[1]).toBe(p.items[1])
  })
})

describe('Validação e migração', () => {
  it('rejeita arquivo inválido com mensagem clara', () => {
    expect(() => migrateAndValidate({ foo: 1 })).toThrow(ProjectValidationError)
  })
  it('rejeita esquema mais novo', () => {
    const p = createResidenceProject()
    expect(() => migrateAndValidate({ ...p, schemaVersion: 99 })).toThrow(/versão mais nova/)
  })
  it('rejeita abertura apontando para parede inexistente', () => {
    const p = createResidenceProject()
    const bad = { ...p, openings: [{ ...p.openings[0], wallId: 'nao-existe' }] }
    expect(() => migrateAndValidate(bad)).toThrow(/referências inválidas/)
  })
})

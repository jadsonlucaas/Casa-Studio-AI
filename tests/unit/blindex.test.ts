import { describe, expect, it } from 'vitest'
import { blindexLeaves, blindexPatch, blocksPassage, BLINDEX_OVERLAP, supportsBlindex } from '../../src/domain/blindex'
import { emptyProject, makeOpening, makeWall } from '../../src/domain/factory'
import { finishFrom } from '../../src/domain/materials'
import { addOpening, addWall, updateOpening } from '../../src/domain/operations'
import { ProjectSchema } from '../../src/domain/schema'
import { walkContact } from '../../src/domain/walk'

describe('Portas e janelas de blindex', () => {
  it('cria porta e janela de blindex com vidro temperado como acabamento', () => {
    const d = makeOpening({ kind: 'door', wallId: 'w', offset: 1, blindex: 'abrir' })
    expect(d.blindex).toBe('abrir')
    expect(d.finish.materialId).toBe('esquadria_blindex')
    const j = makeOpening({ kind: 'window', wallId: 'w', offset: 1, blindex: 'correr' })
    expect(j.blindex).toBe('correr')
    // Passagem (vão livre) não tem vidro.
    const p = makeOpening({ kind: 'opening', wallId: 'w', offset: 1, blindex: 'fixo' })
    expect(p.blindex).toBeUndefined()
    expect(supportsBlindex('opening')).toBe(false)
  })

  it('porta comum continua igual (sem campo blindex)', () => {
    const d = makeOpening({ kind: 'door', wallId: 'w', offset: 1 })
    expect('blindex' in d).toBe(false)
    expect(d.finish.materialId).toBe('esquadria_madeira')
  })

  it('ligar troca o acabamento para vidro; desligar volta à esquadria padrão', () => {
    const d = makeOpening({ kind: 'door', wallId: 'w', offset: 1 })
    const on = { ...d, ...blindexPatch(d, 'correr') }
    expect(on.blindex).toBe('correr')
    expect(on.finish.materialId).toBe('esquadria_blindex')
    // Trocar o modo preserva o vidro escolhido (ex.: fumê).
    const fume = { ...on, finish: finishFrom('esquadria_blindex_fume') }
    expect(blindexPatch(fume, 'fixo').finish?.materialId).toBe('esquadria_blindex_fume')
    const off = { ...on, ...blindexPatch(on, null) }
    expect(off.blindex).toBeUndefined()
    expect(off.finish.materialId).toBe('esquadria_madeira')
  })

  it('folhas: de correr são duas com transpasse; porta larga de abrir tem duas folhas', () => {
    const c = blindexLeaves('window', 'correr', 1.6)
    expect(c).toHaveLength(2)
    expect(c[0].z).not.toBe(c[1].z)
    const overlap = c[0].u + c[0].width / 2 - (c[1].u - c[1].width / 2)
    expect(overlap).toBeGreaterThan(0)
    expect(overlap).toBeLessThanOrEqual(BLINDEX_OVERLAP)
    // Cobre o vão inteiro.
    expect(c[0].u - c[0].width / 2).toBeCloseTo(-0.8, 2)
    expect(c[1].u + c[1].width / 2).toBeCloseTo(0.8, 2)
    expect(blindexLeaves('door', 'abrir', 0.9)).toHaveLength(1)
    expect(blindexLeaves('door', 'abrir', 1.4)).toHaveLength(2)
    expect(blindexLeaves('door', 'fixo', 1.4)).toHaveLength(1)
  })

  it('projeto com blindex passa na validação e projeto antigo (sem o campo) também', () => {
    let p = emptyProject('Teste')
    const w = makeWall({ floorId: p.floors[0].id, start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.15, height: 2.6 })
    p = addWall(p, w)
    const o = makeOpening({ kind: 'door', wallId: w.id, offset: 2 })
    p = addOpening(p, o)
    expect(ProjectSchema.safeParse(p).success).toBe(true)
    p = updateOpening(p, o.id, blindexPatch(o, 'correr'))
    expect(p.openings[0].blindex).toBe('correr')
    expect(ProjectSchema.safeParse(p).success).toBe(true)
  })

  it('caminhar: porta de blindex de abrir/correr dá passagem; painel fixo não', () => {
    expect(blocksPassage({ kind: 'door', blindex: 'correr' })).toBe(false)
    expect(blocksPassage({ kind: 'door', blindex: 'fixo' })).toBe(true)
    expect(blocksPassage({ kind: 'window', blindex: 'correr' })).toBe(true)
    let p = emptyProject('Teste')
    const w = makeWall({ floorId: p.floors[0].id, start: { x: 0, y: 0 }, end: { x: 4, y: 0 }, thickness: 0.15, height: 2.6 })
    p = addWall(p, w)
    const o = makeOpening({ kind: 'door', wallId: w.id, offset: 2, width: 0.9, blindex: 'correr' })
    p = addOpening(p, o)
    expect(walkContact(p, { x: 2, y: 0 })).toBeNull()
    p = updateOpening(p, o.id, { blindex: 'fixo' })
    expect(walkContact(p, { x: 2, y: 0 })).not.toBeNull()
  })
})

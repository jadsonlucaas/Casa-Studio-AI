import { describe, expect, it } from 'vitest'
import { cabinetPieces, clampNiche, defaultNiche } from '../../src/domain/niche'
import { ItemSchema } from '../../src/domain/schema'
import { createResidenceProject } from '../../src/domain/seed'

const vol = (ps: ReturnType<typeof cabinetPieces>, role: string) => ps.filter((p) => p.role === role).reduce((s, p) => s + p.sx * p.sy * p.sz, 0)

describe('Nicho em armário', () => {
  it('sem nicho: caixa inteira e portas de ~45 cm', () => {
    const ps = cabinetPieces(1.2, 0.85, 0.55)
    expect(ps.filter((p) => p.role === 'body')).toHaveLength(1)
    expect(ps.filter((p) => p.role === 'door')).toHaveLength(3)
  })

  it('com nicho: a caixa perde exatamente o volume do vão e ganha um fundo', () => {
    const [w, h, d] = [1.2, 2.1, 0.55]
    const niche = { left: 0.1, width: 1.0, bottom: 0.9, height: 0.4 }
    const ps = cabinetPieces(w, h, d, niche)
    expect(vol(ps, 'body')).toBeCloseTo(w * h * d - niche.width * niche.height * d, 9)
    expect(ps.filter((p) => p.role === 'back')).toHaveLength(1)
    // Nenhuma porta cobre o vão.
    for (const p of ps.filter((x) => x.role === 'door')) {
      const x0 = p.x - p.sx / 2
      const x1 = p.x + p.sx / 2
      const y0 = p.y - p.sy / 2
      const y1 = p.y + p.sy / 2
      const nx0 = -w / 2 + niche.left
      const overlapX = Math.min(x1, nx0 + niche.width) - Math.max(x0, nx0)
      const overlapY = Math.min(y1, niche.bottom + niche.height) - Math.max(y0, niche.bottom)
      expect(overlapX > 1e-6 && overlapY > 1e-6).toBe(false)
    }
  })

  it('mantém o nicho dentro do armário', () => {
    expect(clampNiche({ width: 1, height: 1 }, { left: 0.9, width: 0.5, bottom: -1, height: 3 })).toEqual({ left: 0.5, width: 0.5, bottom: 0, height: 1 })
    const n = defaultNiche({ width: 0.6, height: 2.1 })
    expect(n.left + n.width).toBeLessThanOrEqual(0.6)
    expect(n.bottom + n.height).toBeLessThanOrEqual(2.1)
  })

  it('o campo é opcional: projetos antigos continuam válidos e o nicho é salvo', () => {
    const it0 = createResidenceProject().items.find((i) => i.catalogId === 'paneleiro')!
    expect(ItemSchema.parse(it0).niche).toBeUndefined()
    const withNiche = { ...it0, niche: { left: 0, width: 0.6, bottom: 1, height: 0.4 } }
    expect(ItemSchema.parse(withNiche).niche).toEqual(withNiche.niche)
  })
})

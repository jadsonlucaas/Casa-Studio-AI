/**
 * Nicho (vão aberto) em armários: ajuste das medidas e montagem das peças do armário.
 * Coordenadas locais do móvel: x ao longo da largura (centro = 0), y para cima a partir da base,
 * z na profundidade (frente = +d/2).
 */
import { roundMeters } from './units'
import type { Item, Niche } from './schema'

/** Espessura das peças que fecham o nicho (fundo, laterais). */
export const NICHE_PANEL = 0.018
const MIN = 0.05

/** Nicho sugerido ao ligar a opção: faixa no meio do armário, com 10 cm de cada lado. */
export function defaultNiche(item: Pick<Item, 'width' | 'height'>): Niche {
  const side = item.width > 0.4 ? 0.1 : 0
  const height = roundMeters(Math.min(0.45, item.height * 0.35))
  return clampNiche(item, { left: side, width: item.width - 2 * side, bottom: roundMeters((item.height - height) / 2), height })
}

/** Mantém o nicho dentro do armário (medidas mínimas de 5 cm). */
export function clampNiche(item: Pick<Item, 'width' | 'height'>, n: Niche): Niche {
  const width = Math.min(Math.max(n.width, MIN), item.width)
  const left = Math.min(Math.max(n.left, 0), item.width - width)
  const height = Math.min(Math.max(n.height, MIN), item.height)
  const bottom = Math.min(Math.max(n.bottom, 0), item.height - height)
  return { left: roundMeters(left), width: roundMeters(width), bottom: roundMeters(bottom), height: roundMeters(height) }
}

export interface Piece {
  key: string
  /** Centro */
  x: number
  y: number
  z: number
  sx: number
  sy: number
  sz: number
  /** door = porta (cor secundária); body = caixa; back = fundo do nicho. */
  role: 'body' | 'door' | 'back'
}

/** Portas de uma faixa horizontal [x0,x1] × [y0,y1], divididas em módulos de ~45 cm. */
function doors(prefix: string, x0: number, x1: number, y0: number, y1: number, d: number): Piece[] {
  const w = x1 - x0
  const h = y1 - y0
  if (w < MIN || h < MIN) return []
  const n = Math.max(1, Math.round(w / 0.45))
  const dw = w / n
  return Array.from({ length: n }, (_, i) => ({
    key: `${prefix}${i}`,
    x: x0 + dw * (i + 0.5),
    y: (y0 + y1) / 2,
    z: d / 2 + 0.005,
    sx: dw - 0.01,
    sy: h - 0.02,
    sz: 0.01,
    role: 'door' as const,
  }))
}

/** Peças do armário (caixa e portas), com o nicho aberto quando houver. */
export function cabinetPieces(w: number, h: number, d: number, niche?: Niche): Piece[] {
  const L = -w / 2
  if (!niche) return [{ key: 'body', x: 0, y: h / 2, z: 0, sx: w, sy: h, sz: d, role: 'body' }, ...doors('door', L, -L, 0, h, d)]
  const n = clampNiche({ width: w, height: h }, niche)
  const nx0 = L + n.left
  const nx1 = nx0 + n.width
  const ny0 = n.bottom
  const ny1 = n.bottom + n.height
  const out: Piece[] = []
  const body = (key: string, x0: number, x1: number, y0: number, y1: number) => {
    if (x1 - x0 > 1e-4 && y1 - y0 > 1e-4) out.push({ key, x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: 0, sx: x1 - x0, sy: y1 - y0, sz: d, role: 'body' })
  }
  // Caixa: abaixo, acima, à esquerda e à direita do nicho; fundo fechando o vão.
  body('below', L, -L, 0, ny0)
  body('above', L, -L, ny1, h)
  body('left', L, nx0, ny0, ny1)
  body('right', nx1, -L, ny0, ny1)
  out.push({ key: 'nicheBack', x: (nx0 + nx1) / 2, y: (ny0 + ny1) / 2, z: -d / 2 + NICHE_PANEL / 2, sx: n.width, sy: n.height, sz: NICHE_PANEL, role: 'back' })
  // Portas: colunas à esquerda e à direita (altura toda) e, sob/sobre o nicho, faixas próprias.
  out.push(...doors('dl', L, nx0, 0, h, d))
  out.push(...doors('dr', nx1, -L, 0, h, d))
  out.push(...doors('db', nx0, nx1, 0, ny0, d))
  out.push(...doors('da', nx0, nx1, ny1, h, d))
  return out
}

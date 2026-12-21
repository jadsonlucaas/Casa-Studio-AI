import { OPENING_DEFAULTS } from './factory'
import { finishFrom } from './materials'
import type { BlindexMode, Opening, OpeningKind } from './schema'

/**
 * Portas e janelas de blindex (vidro temperado de 8–10 mm, sem moldura,
 * com ferragens metálicas aparentes).
 * - `opening.blindex` guarda o modo: de abrir (pivotante/basculante), de correr ou fixo.
 * - O acabamento (finish) passa a ser o vidro; as ferragens são desenhadas em metal.
 */

export const BLINDEX_MATERIAL = 'esquadria_blindex'
/** Espessura visual da folha de vidro no 3D. */
export const BLINDEX_GLASS = 0.01
/** Transpasse entre as folhas de correr. */
export const BLINDEX_OVERLAP = 0.05

export const BLINDEX_MODES: BlindexMode[] = ['abrir', 'correr', 'fixo']

export function blindexModeLabel(kind: OpeningKind, mode: BlindexMode): string {
  if (mode === 'correr') return 'De correr'
  if (mode === 'fixo') return 'Fixo'
  return kind === 'window' ? 'Basculante / maxim-ar' : 'De abrir (pivotante)'
}

/** Portas e janelas podem ser de blindex; passagens (vão livre) não. */
export function supportsBlindex(kind: OpeningKind): boolean {
  return kind === 'door' || kind === 'window'
}

function isGlassFinish(materialId: string): boolean {
  return materialId.startsWith('esquadria_blindex')
}

/**
 * Alteração para ligar (mode) ou desligar (null) o blindex.
 * Ligar troca o acabamento para vidro temperado; desligar volta à esquadria padrão
 * do tipo — só se o acabamento ainda for de vidro (escolha do usuário é preservada).
 */
export function blindexPatch(o: Pick<Opening, 'kind' | 'finish' | 'blindex'>, mode: BlindexMode | null): Partial<Opening> {
  if (!supportsBlindex(o.kind)) return {}
  if (mode) {
    return { blindex: mode, finish: isGlassFinish(o.finish.materialId) ? o.finish : finishFrom(BLINDEX_MATERIAL) }
  }
  return { blindex: undefined, finish: isGlassFinish(o.finish.materialId) ? finishFrom(OPENING_DEFAULTS[o.kind].material) : o.finish }
}

export interface GlassLeaf {
  /** Centro da folha ao longo do vão (0 = centro do vão). */
  u: number
  /** Deslocamento na espessura da parede (folhas de correr ficam em trilhos diferentes). */
  z: number
  width: number
  /** Folha fixa (não abre). */
  fixed: boolean
  /** Posição do puxador ao longo do vão (portas). */
  handle?: number
  /** Posição dos pivôs (porta de abrir). */
  pivot?: number
  /** De correr: para que lado a folha corre ao abrir (-1 = início do vão, 1 = fim). */
  slide?: -1 | 1
}

type LeafSource = Pick<Opening, 'kind' | 'hinge' | 'centerOpening'>

/** Largura mínima para a porta de abrir ganhar, sozinha, duas folhas. */
export const AUTO_DOUBLE_WIDTH = 1.2

/** A porta de blindex tem abertura no meio? (só portas de abrir ou de correr) */
export function hasCenterOpening(o: LeafSource, mode: BlindexMode, w: number): boolean {
  if (o.kind !== 'door' || mode === 'fixo') return false
  return o.centerOpening ?? (mode === 'abrir' && w >= AUTO_DOUBLE_WIDTH)
}

/** Folhas de vidro de um vão de largura `w`. */
export function blindexLeaves(o: LeafSource, mode: BlindexMode, w: number): GlassLeaf[] {
  const gap = 0.006
  const door = o.kind === 'door'
  const H = 0.08 // distância do puxador à borda da folha
  const P = 0.07 // distância do pivô à borda da folha
  const center = hasCenterOpening(o, mode, w)
  if (mode === 'correr' && center) {
    // Quatro folhas: duas fixas nas laterais (trilho de trás) e duas centrais que
    // correm para os lados por cima delas.
    const lw = (w + 3 * BLINDEX_OVERLAP) / 4
    const fx = -w / 2 + lw / 2
    const mx = -w / 2 + lw + lw / 2 - BLINDEX_OVERLAP
    return [
      { u: fx, z: -0.012, width: lw - gap, fixed: true },
      { u: mx, z: 0.012, width: lw - gap, fixed: false, handle: mx + lw / 2 - H, slide: -1 },
      { u: -mx, z: 0.012, width: lw - gap, fixed: false, handle: -mx - lw / 2 + H, slide: 1 },
      { u: -fx, z: -0.012, width: lw - gap, fixed: true },
    ]
  }
  if (mode === 'correr') {
    // Duas folhas em trilhos paralelos, com transpasse no meio.
    const lw = (w + BLINDEX_OVERLAP) / 2
    const a = -w / 2 + lw / 2
    const b = w / 2 - lw / 2
    return [
      { u: a, z: -0.012, width: lw - gap, fixed: false, ...(door ? { handle: a + lw / 2 - H } : {}), slide: 1 },
      { u: b, z: 0.012, width: lw - gap, fixed: false, ...(door ? { handle: b - lw / 2 + H } : {}), slide: -1 },
    ]
  }
  if (mode === 'abrir' && center) {
    // Duas folhas com pivôs nas laterais, encontrando-se no centro.
    const lw = w / 2
    return [
      { u: -lw / 2, z: 0, width: lw - gap, fixed: false, handle: -H, pivot: -w / 2 + P },
      { u: lw / 2, z: 0, width: lw - gap, fixed: false, handle: H, pivot: w / 2 - P },
    ]
  }
  if (mode === 'abrir' && door) {
    const s = o.hinge === 'start' ? -1 : 1
    return [{ u: 0, z: 0, width: w - gap, fixed: false, handle: -s * (w / 2 - H), pivot: s * (w / 2 - P) }]
  }
  return [{ u: 0, z: 0, width: w - gap, fixed: mode === 'fixo' }]
}

/** Uma porta de blindex fixa é um painel de vidro: não dá passagem ao caminhar. */
export function blocksPassage(o: Pick<Opening, 'kind' | 'blindex'>): boolean {
  return o.kind === 'window' || (o.kind === 'door' && o.blindex === 'fixo')
}

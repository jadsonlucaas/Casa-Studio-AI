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
}

/** Folhas de vidro de um vão de largura `w`. */
export function blindexLeaves(kind: OpeningKind, mode: BlindexMode, w: number): GlassLeaf[] {
  const gap = 0.006
  if (mode === 'correr') {
    // Duas folhas em trilhos paralelos, com transpasse no meio.
    const lw = (w + BLINDEX_OVERLAP) / 2
    return [
      { u: -w / 2 + lw / 2, z: -0.012, width: lw - gap },
      { u: w / 2 - lw / 2, z: 0.012, width: lw - gap },
    ]
  }
  // Porta larga de abrir vira porta de duas folhas.
  if (kind === 'door' && mode === 'abrir' && w >= 1.2) {
    const lw = w / 2
    return [
      { u: -lw / 2, z: 0, width: lw - gap },
      { u: lw / 2, z: 0, width: lw - gap },
    ]
  }
  return [{ u: 0, z: 0, width: w - gap }]
}

/** Uma porta de blindex fixa é um painel de vidro: não dá passagem ao caminhar. */
export function blocksPassage(o: Pick<Opening, 'kind' | 'blindex'>): boolean {
  return o.kind === 'window' || (o.kind === 'door' && o.blindex === 'fixo')
}

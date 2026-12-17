/**
 * Móvel a partir de fotografia (caminho A): a IA devolve uma ESTIMATIVA e este módulo a converte
 * num móvel paramétrico do catálogo. Regras de fidelidade:
 * - nada entra no projeto sem revisão do usuário (a tela de revisão usa `guessToDraft`);
 * - medidas e posição ficam sempre "estimado", origem "fotografia";
 * - o móvel entra como "planejado" por padrão (não afirmamos que ele existe na residência);
 * - medidas confirmadas de outros elementos nunca são tocadas (só criamos um item novo).
 */
import { z } from 'zod'
import { CATALOG, getCatalogEntry, type CatalogEntry } from './catalog'
import { finishFrom, MATERIALS } from './materials'
import { makeItemFromCatalog } from './factory'
import type { Existence, Item, Point, SofaParams } from './schema'

/** Tipos do catálogo que a IA pode escolher (tudo, menos estrutura da casa). */
export const PHOTO_CATALOG: CatalogEntry[] = CATALOG.filter((c) => c.kind !== 'structural')
export const PHOTO_MATERIALS = MATERIALS.filter((m) => m.category === 'movel')
export const FALLBACK_CATALOG_ID = 'movel_personalizado'

/** Limites de sanidade (m). Fora disso a estimativa é descartada em favor da medida típica do catálogo. */
export const DIM_MIN = 0.02
export const DIM_MAX = 6

const HEX = /^#[0-9a-f]{6}$/i

/** Resposta da Edge Function "analisar-movel". Validada aqui: nunca confiamos no formato. */
export const FurnitureGuessSchema = z.object({
  found: z.boolean(),
  catalogId: z.string(),
  name: z.string().max(120),
  width: z.number(),
  depth: z.number(),
  height: z.number(),
  color: z.string(),
  accentColor: z.string(),
  materialId: z.string(),
  finishLabel: z.string().max(200),
  sofaType: z.enum(['nenhum', 'dois_lugares', 'tres_lugares', 'L', 'chaise', 'retratil']),
  seats: z.number().int(),
  chaiseSide: z.enum(['nenhum', 'esquerda', 'direita']),
  confidence: z.enum(['alta', 'media', 'baixa']),
  notes: z.string().max(1000),
})
export type FurnitureGuess = z.infer<typeof FurnitureGuessSchema>

export const CONFIDENCE_LABEL: Record<FurnitureGuess['confidence'], string> = { alta: 'Alta', media: 'Média', baixa: 'Baixa' }

/** Rascunho editável mostrado na tela de revisão. */
export interface FurnitureDraft {
  catalogId: string
  name: string
  width: number
  depth: number
  height: number
  color: string
  accentColor: string | undefined
  materialId: string
  finishLabel: string
  sofa: SofaParams | undefined
  status: Existence
  confidence: FurnitureGuess['confidence']
  notes: string
  /** Campos em que a estimativa da IA foi descartada (fora dos limites) e a medida típica foi usada. */
  replaced: string[]
}

/** Opções enviadas à função (ids e nomes apenas). */
export function photoOptions() {
  return {
    catalog: PHOTO_CATALOG.map((c) => ({ id: c.id, name: c.name })),
    materials: PHOTO_MATERIALS.map((m) => ({ id: m.id, name: m.name })),
  }
}

const round2 = (n: number) => Math.round(n * 100) / 100

function dim(v: number, fallback: number, field: string, replaced: string[]): number {
  if (Number.isFinite(v) && v >= DIM_MIN && v <= DIM_MAX) return round2(v)
  replaced.push(field)
  return fallback
}

/** Converte a resposta da IA num rascunho seguro (ids conhecidos, medidas plausíveis, cores válidas). */
export function guessToDraft(raw: unknown): FurnitureDraft {
  const g = FurnitureGuessSchema.parse(raw)
  const entry = PHOTO_CATALOG.find((c) => c.id === g.catalogId) ?? getCatalogEntry(FALLBACK_CATALOG_ID)!
  const replaced: string[] = []
  const width = dim(g.width, entry.width, 'width', replaced)
  const depth = dim(g.depth, entry.depth, 'depth', replaced)
  const height = dim(g.height, entry.height, 'height', replaced)
  const materialId = PHOTO_MATERIALS.some((m) => m.id === g.materialId) ? g.materialId : entry.materialId
  const color = HEX.test(g.color) ? g.color.toLowerCase() : entry.color
  const accentColor = HEX.test(g.accentColor) ? g.accentColor.toLowerCase() : undefined

  let sofa: SofaParams | undefined
  if (entry.sofa) {
    sofa = structuredClone(entry.sofa)
    if (g.sofaType !== 'nenhum') sofa.sofaType = g.sofaType
    if (g.seats >= 1 && g.seats <= 8) sofa.seats = g.seats
    if (g.chaiseSide !== 'nenhum') sofa.chaiseSide = g.chaiseSide
    sofa.closedDepth = depth
    sofa.openDepth = Math.max(sofa.openDepth, depth)
  }

  return {
    catalogId: entry.id,
    name: g.name.trim() || entry.name,
    width,
    depth,
    height,
    color,
    accentColor,
    materialId,
    finishLabel: g.finishLabel.trim(),
    sofa,
    status: 'planejado',
    confidence: g.confidence,
    notes: g.notes.trim(),
    replaced,
  }
}

/** Campos do item derivados do rascunho revisado (origem fotografia, medidas e posição estimadas). */
export function draftOverrides(d: FurnitureDraft, photoName: string): Partial<Omit<Item, 'id' | 'type'>> {
  const entry = getCatalogEntry(d.catalogId) ?? getCatalogEntry(FALLBACK_CATALOG_ID)!
  const note = `Criado a partir da fotografia "${photoName}" com estimativa por IA (confiança ${CONFIDENCE_LABEL[d.confidence].toLowerCase()}). Confira as medidas e a posição.${d.notes ? ` ${d.notes}` : ''}`
  return {
    name: d.name,
    status: d.status,
    source: 'fotografia',
    verification: { dimensions: 'estimado', position: 'estimado', pendingFields: ['width', 'depth', 'height', 'position'], note: note.slice(0, 1200) },
    width: d.width,
    depth: d.depth,
    height: d.height,
    finish: finishFrom(d.materialId, d.color),
    finishLabel: d.finishLabel,
    accentColor: d.accentColor,
    sofa: entry.sofa ? d.sofa : undefined,
  }
}

/** Cria o item (ainda não adicionado ao projeto) a partir do rascunho revisado. */
export function draftToItem(d: FurnitureDraft, floorId: string, position: Point, photoName: string): Item {
  const entry = getCatalogEntry(d.catalogId) ?? getCatalogEntry(FALLBACK_CATALOG_ID)!
  return makeItemFromCatalog(entry.id, floorId, position, draftOverrides(d, photoName))
}

import type { Finish } from './schema'

export type MaterialCategory = 'piso' | 'parede' | 'teto' | 'movel' | 'esquadria'
/** Padrão procedural usado para textura simplificada (sem imagens externas). */
export type MaterialPattern = 'liso' | 'piso_grande' | 'ceramica' | 'tabuas' | 'veios' | 'concreto' | 'tecido' | 'escovado' | 'marmore'

export interface MaterialDef {
  id: string
  name: string
  category: MaterialCategory
  color: string
  gloss: number
  metalness: number
  opacity: number
  pattern: MaterialPattern
  /** Tamanho do módulo do padrão em metros (ex.: placa 0,60 m). */
  patternSize: number
}

export const MATERIALS: MaterialDef[] = [
  // Pisos
  { id: 'piso_porcelanato_acetinado', name: 'Porcelanato acetinado', category: 'piso', color: '#c9c9c6', gloss: 0.35, metalness: 0, opacity: 1, pattern: 'piso_grande', patternSize: 0.6 },
  { id: 'piso_porcelanato_polido', name: 'Porcelanato polido', category: 'piso', color: '#d8d6d0', gloss: 0.85, metalness: 0, opacity: 1, pattern: 'piso_grande', patternSize: 0.8 },
  { id: 'piso_ceramica', name: 'Cerâmica', category: 'piso', color: '#c2a98a', gloss: 0.4, metalness: 0, opacity: 1, pattern: 'ceramica', patternSize: 0.45 },
  { id: 'piso_madeira', name: 'Madeira', category: 'piso', color: '#9b6b43', gloss: 0.3, metalness: 0, opacity: 1, pattern: 'tabuas', patternSize: 0.2 },
  { id: 'piso_laminado', name: 'Laminado', category: 'piso', color: '#a88560', gloss: 0.25, metalness: 0, opacity: 1, pattern: 'tabuas', patternSize: 0.19 },
  { id: 'piso_vinilico', name: 'Vinílico', category: 'piso', color: '#b39b7d', gloss: 0.2, metalness: 0, opacity: 1, pattern: 'tabuas', patternSize: 0.18 },
  { id: 'piso_cimento_queimado', name: 'Cimento queimado', category: 'piso', color: '#9a9a97', gloss: 0.3, metalness: 0, opacity: 1, pattern: 'concreto', patternSize: 1 },
  // Paredes
  { id: 'parede_pintura_fosca', name: 'Pintura fosca', category: 'parede', color: '#f2f0ea', gloss: 0.05, metalness: 0, opacity: 1, pattern: 'liso', patternSize: 1 },
  { id: 'parede_pintura_acetinada', name: 'Pintura acetinada', category: 'parede', color: '#f2f0ea', gloss: 0.3, metalness: 0, opacity: 1, pattern: 'liso', patternSize: 1 },
  { id: 'parede_pintura_semibrilho', name: 'Pintura semibrilho', category: 'parede', color: '#f2f0ea', gloss: 0.55, metalness: 0, opacity: 1, pattern: 'liso', patternSize: 1 },
  { id: 'parede_revestimento_ceramico', name: 'Revestimento cerâmico', category: 'parede', color: '#e8e4da', gloss: 0.6, metalness: 0, opacity: 1, pattern: 'ceramica', patternSize: 0.2 },
  { id: 'parede_porcelanato', name: 'Porcelanato (parede)', category: 'parede', color: '#d9d6cf', gloss: 0.5, metalness: 0, opacity: 1, pattern: 'piso_grande', patternSize: 0.6 },
  { id: 'parede_madeira', name: 'Madeira (parede)', category: 'parede', color: '#8d6240', gloss: 0.25, metalness: 0, opacity: 1, pattern: 'tabuas', patternSize: 0.15 },
  // Tetos
  { id: 'teto_madeira', name: 'Madeira', category: 'teto', color: '#a5764b', gloss: 0.2, metalness: 0, opacity: 1, pattern: 'tabuas', patternSize: 0.1 },
  { id: 'teto_madeira_tabica', name: 'Forro de madeira com tabica', category: 'teto', color: '#a5764b', gloss: 0.2, metalness: 0, opacity: 1, pattern: 'tabuas', patternSize: 0.1 },
  { id: 'teto_gesso', name: 'Gesso', category: 'teto', color: '#f5f5f2', gloss: 0.05, metalness: 0, opacity: 1, pattern: 'liso', patternSize: 1 },
  { id: 'teto_pvc', name: 'PVC', category: 'teto', color: '#f0f0ee', gloss: 0.4, metalness: 0, opacity: 1, pattern: 'tabuas', patternSize: 0.2 },
  { id: 'teto_concreto', name: 'Concreto', category: 'teto', color: '#a3a3a0', gloss: 0.1, metalness: 0, opacity: 1, pattern: 'concreto', patternSize: 1 },
  { id: 'teto_forro_tabica', name: 'Forro com tabica', category: 'teto', color: '#f3f2ee', gloss: 0.05, metalness: 0, opacity: 1, pattern: 'liso', patternSize: 1 },
  // Móveis
  { id: 'movel_mdf', name: 'MDF', category: 'movel', color: '#e9e5dc', gloss: 0.3, metalness: 0, opacity: 1, pattern: 'liso', patternSize: 1 },
  { id: 'movel_mdp', name: 'MDP', category: 'movel', color: '#d9cbb3', gloss: 0.2, metalness: 0, opacity: 1, pattern: 'liso', patternSize: 1 },
  { id: 'movel_madeira', name: 'Madeira', category: 'movel', color: '#9a6a42', gloss: 0.3, metalness: 0, opacity: 1, pattern: 'veios', patternSize: 0.5 },
  { id: 'movel_vidro', name: 'Vidro', category: 'movel', color: '#cfe6ee', gloss: 0.95, metalness: 0, opacity: 0.35, pattern: 'liso', patternSize: 1 },
  { id: 'movel_metal', name: 'Metal pintado', category: 'movel', color: '#3b3b3b', gloss: 0.5, metalness: 0.6, opacity: 1, pattern: 'liso', patternSize: 1 },
  { id: 'movel_inox', name: 'Aço inoxidável', category: 'movel', color: '#c4c7c9', gloss: 0.75, metalness: 0.35, opacity: 1, pattern: 'escovado', patternSize: 0.3 },
  { id: 'movel_marmore', name: 'Mármore', category: 'movel', color: '#ecebe7', gloss: 0.75, metalness: 0, opacity: 1, pattern: 'marmore', patternSize: 0.8 },
  { id: 'movel_granito', name: 'Granito', category: 'movel', color: '#3a3a3c', gloss: 0.7, metalness: 0, opacity: 1, pattern: 'concreto', patternSize: 0.4 },
  { id: 'movel_tecido', name: 'Tecido', category: 'movel', color: '#8a8580', gloss: 0.02, metalness: 0, opacity: 1, pattern: 'tecido', patternSize: 0.05 },
  // Esquadrias
  { id: 'esquadria_madeira', name: 'Madeira (esquadria)', category: 'esquadria', color: '#7a5233', gloss: 0.3, metalness: 0, opacity: 1, pattern: 'veios', patternSize: 0.5 },
  { id: 'esquadria_aluminio', name: 'Alumínio', category: 'esquadria', color: '#d0d2d4', gloss: 0.6, metalness: 0.7, opacity: 1, pattern: 'liso', patternSize: 1 },
  { id: 'esquadria_vidro', name: 'Vidro (esquadria)', category: 'esquadria', color: '#bcd9e6', gloss: 0.95, metalness: 0, opacity: 0.3, pattern: 'liso', patternSize: 1 },
  { id: 'esquadria_blindex', name: 'Vidro temperado (blindex)', category: 'esquadria', color: '#cfe8df', gloss: 0.95, metalness: 0, opacity: 0.32, pattern: 'liso', patternSize: 1 },
  { id: 'esquadria_blindex_fume', name: 'Vidro temperado fumê', category: 'esquadria', color: '#5d6466', gloss: 0.95, metalness: 0, opacity: 0.45, pattern: 'liso', patternSize: 1 },
]

export const MATERIAL_CATEGORY_LABEL: Record<MaterialCategory, string> = {
  piso: 'Pisos',
  parede: 'Paredes',
  teto: 'Tetos',
  movel: 'Móveis',
  esquadria: 'Esquadrias',
}

export function getMaterial(id: string): MaterialDef {
  return MATERIALS.find((m) => m.id === id) ?? MATERIALS[0]
}

/** Cria um acabamento a partir de um material da biblioteca (cor opcional). */
export function finishFrom(materialId: string, color?: string): Finish {
  const m = getMaterial(materialId)
  return { materialId: m.id, color: color ?? m.color, gloss: m.gloss, opacity: m.opacity, textureScale: 1, textureRotation: 0 }
}

/** Cor aproximada da tinta "Algodão Egípcio" (cor de referência; tom exato depende do fabricante). */
export const COLOR_ALGODAO_EGIPCIO = '#ece3d0'
export const COLOR_CINZA_CLARO = '#cfcfcb'

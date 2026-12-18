import type { CabinetProposal, ItemKind, SofaParams } from './schema'

/** Forma paramétrica usada pelos renderizadores 2D e 3D. */
export type Shape =
  | 'box'
  | 'sofa'
  | 'armchair'
  | 'table'
  | 'chair'
  | 'bed'
  | 'cabinet'
  | 'shelf'
  | 'tv'
  | 'fridge'
  | 'stove'
  | 'cooktop'
  | 'sink'
  | 'basin'
  | 'toilet'
  | 'mirror'
  | 'shower'
  | 'lamp'
  | 'cylinder'
  | 'pillar'
  | 'ac'
  | 'headboard'

export type LibraryGroup = 'sala' | 'cozinha' | 'quarto' | 'banheiro' | 'estrutural' | 'iluminacao' | 'eletro' | 'utilidades'

export const GROUP_LABEL: Record<LibraryGroup, string> = {
  sala: 'Sala',
  cozinha: 'Cozinha',
  quarto: 'Quarto',
  banheiro: 'Banheiro',
  estrutural: 'Elementos estruturais',
  iluminacao: 'Iluminação',
  eletro: 'Eletrodomésticos',
  utilidades: 'Utilidades',
}

export interface CatalogEntry {
  id: string
  name: string
  group: LibraryGroup
  kind: ItemKind
  category: string
  shape: Shape
  width: number
  depth: number
  height: number
  elevation: number
  materialId: string
  color: string
  cornerRadius?: number
  sofa?: SofaParams
  cabinetProposal?: CabinetProposal
  /** Objeto fixado na parede (TV, armário superior…) — apenas informativo. */
  mount?: 'piso' | 'parede' | 'teto' | 'bancada'
}

const sofa = (p: Partial<SofaParams> & Pick<SofaParams, 'sofaType' | 'seats'>, depth: number): SofaParams => ({
  armWidth: 0.2,
  chaiseLength: 0,
  chaiseSide: 'direita',
  closedDepth: depth,
  openDepth: depth + 0.6,
  retractState: 'fechado',
  fabric: 'Tecido liso',
  ...p,
})

const FAB = '#8a8580'

export const CATALOG: CatalogEntry[] = [
  // Sala
  { id: 'sofa_2', name: 'Sofá de dois lugares', group: 'sala', kind: 'furniture', category: 'Sofás', shape: 'sofa', width: 1.5, depth: 0.9, height: 0.85, elevation: 0, materialId: 'movel_tecido', color: FAB, sofa: sofa({ sofaType: 'dois_lugares', seats: 2 }, 0.9) },
  { id: 'sofa_3', name: 'Sofá de três lugares', group: 'sala', kind: 'furniture', category: 'Sofás', shape: 'sofa', width: 2.1, depth: 0.9, height: 0.85, elevation: 0, materialId: 'movel_tecido', color: FAB, sofa: sofa({ sofaType: 'tres_lugares', seats: 3 }, 0.9) },
  { id: 'sofa_l', name: 'Sofá em L', group: 'sala', kind: 'furniture', category: 'Sofás', shape: 'sofa', width: 1.95, depth: 1.0, height: 0.85, elevation: 0, materialId: 'movel_tecido', color: FAB, sofa: sofa({ sofaType: 'L', seats: 3, chaiseLength: 1.55 }, 1.0) },
  { id: 'sofa_chaise', name: 'Sofá com chaise', group: 'sala', kind: 'furniture', category: 'Sofás', shape: 'sofa', width: 2.2, depth: 0.95, height: 0.85, elevation: 0, materialId: 'movel_tecido', color: FAB, sofa: sofa({ sofaType: 'chaise', seats: 3, chaiseLength: 1.6 }, 0.95) },
  { id: 'sofa_retratil', name: 'Sofá retrátil', group: 'sala', kind: 'furniture', category: 'Sofás', shape: 'sofa', width: 2.0, depth: 1.0, height: 0.95, elevation: 0, materialId: 'movel_tecido', color: FAB, sofa: sofa({ sofaType: 'retratil', seats: 3, openDepth: 1.6 }, 1.0) },
  { id: 'poltrona', name: 'Poltrona', group: 'sala', kind: 'furniture', category: 'Assentos', shape: 'armchair', width: 0.8, depth: 0.8, height: 0.85, elevation: 0, materialId: 'movel_tecido', color: '#7d6e63' },
  { id: 'mesa_centro', name: 'Mesa de centro', group: 'sala', kind: 'furniture', category: 'Mesas', shape: 'table', width: 0.9, depth: 0.5, height: 0.4, elevation: 0, materialId: 'movel_madeira', color: '#9a6a42', cornerRadius: 0.05 },
  { id: 'mesa_lateral', name: 'Mesa lateral', group: 'sala', kind: 'furniture', category: 'Mesas', shape: 'table', width: 0.45, depth: 0.45, height: 0.55, elevation: 0, materialId: 'movel_madeira', color: '#9a6a42' },
  { id: 'rack', name: 'Rack', group: 'sala', kind: 'furniture', category: 'Armazenamento', shape: 'cabinet', width: 1.6, depth: 0.4, height: 0.5, elevation: 0, materialId: 'movel_mdf', color: '#e9e5dc' },
  { id: 'painel_tv', name: 'Painel de televisão', group: 'sala', kind: 'furniture', category: 'Armazenamento', shape: 'box', width: 1.8, depth: 0.04, height: 1.2, elevation: 0.5, materialId: 'movel_madeira', color: '#9a6a42', mount: 'parede' },
  { id: 'tv', name: 'Televisão', group: 'sala', kind: 'appliance', category: 'Eletrônicos', shape: 'tv', width: 1.23, depth: 0.06, height: 0.71, elevation: 1.0, materialId: 'movel_metal', color: '#151515', mount: 'parede' },
  { id: 'estante', name: 'Estante', group: 'sala', kind: 'furniture', category: 'Armazenamento', shape: 'shelf', width: 0.8, depth: 0.35, height: 1.8, elevation: 0, materialId: 'movel_madeira', color: '#9a6a42', cabinetProposal: { enabled: false, glassDoor: false, led: false, orientation: 'vertical', books: 0, glasses: 0 } },
  { id: 'cristaleira', name: 'Cristaleira', group: 'sala', kind: 'furniture', category: 'Armazenamento', shape: 'shelf', width: 0.9, depth: 0.4, height: 1.8, elevation: 0, materialId: 'movel_madeira', color: '#9a6a42', cabinetProposal: { enabled: true, glassDoor: true, led: true, orientation: 'vertical', books: 0, glasses: 8 } },
  { id: 'mesa_jantar', name: 'Mesa de jantar', group: 'sala', kind: 'furniture', category: 'Mesas', shape: 'table', width: 1.3, depth: 0.8, height: 0.76, elevation: 0, materialId: 'movel_madeira', color: '#a77b52', cornerRadius: 0.08 },
  { id: 'cadeira', name: 'Cadeira', group: 'sala', kind: 'furniture', category: 'Assentos', shape: 'chair', width: 0.45, depth: 0.5, height: 0.9, elevation: 0, materialId: 'movel_madeira', color: '#6f5440' },
  // Cozinha
  { id: 'geladeira', name: 'Geladeira', group: 'cozinha', kind: 'appliance', category: 'Eletrodomésticos', shape: 'fridge', width: 0.7, depth: 0.75, height: 1.85, elevation: 0, materialId: 'movel_inox', color: '#c4c7c9' },
  { id: 'fogao', name: 'Fogão', group: 'cozinha', kind: 'appliance', category: 'Eletrodomésticos', shape: 'stove', width: 0.6, depth: 0.6, height: 0.9, elevation: 0, materialId: 'movel_inox', color: '#c4c7c9' },
  { id: 'cooktop', name: 'Cooktop', group: 'cozinha', kind: 'appliance', category: 'Eletrodomésticos', shape: 'cooktop', width: 0.75, depth: 0.5, height: 0.05, elevation: 0.85, materialId: 'movel_vidro', color: '#111111', mount: 'bancada' },
  { id: 'forno_eletrico', name: 'Forno elétrico', group: 'cozinha', kind: 'appliance', category: 'Eletrodomésticos', shape: 'box', width: 0.5, depth: 0.4, height: 0.3, elevation: 0.85, materialId: 'movel_metal', color: '#2a2a2a', mount: 'bancada' },
  { id: 'microondas', name: 'Micro-ondas', group: 'cozinha', kind: 'appliance', category: 'Eletrodomésticos', shape: 'box', width: 0.48, depth: 0.36, height: 0.28, elevation: 0.85, materialId: 'movel_metal', color: '#e0e0e0', mount: 'bancada' },
  { id: 'pia', name: 'Pia', group: 'cozinha', kind: 'furniture', category: 'Bancadas', shape: 'sink', width: 1.2, depth: 0.55, height: 0.85, elevation: 0, materialId: 'movel_inox', color: '#c4c7c9' },
  { id: 'cuba', name: 'Cuba de embutir', group: 'cozinha', kind: 'furniture', category: 'Bancadas', shape: 'basin', width: 0.56, depth: 0.34, height: 0.18, elevation: 0.9, materialId: 'movel_inox', color: '#c4c7c9', mount: 'bancada' },
  { id: 'bancada', name: 'Bancada', group: 'cozinha', kind: 'furniture', category: 'Bancadas', shape: 'box', width: 1.2, depth: 0.55, height: 0.05, elevation: 0.85, materialId: 'movel_mdf', color: '#efefef' },
  { id: 'armario_inferior', name: 'Armário inferior', group: 'cozinha', kind: 'furniture', category: 'Armários', shape: 'cabinet', width: 1.2, depth: 0.55, height: 0.85, elevation: 0, materialId: 'movel_madeira', color: '#a77b52' },
  { id: 'armario_superior', name: 'Armário superior', group: 'cozinha', kind: 'furniture', category: 'Armários', shape: 'cabinet', width: 1.2, depth: 0.35, height: 0.7, elevation: 1.5, materialId: 'movel_madeira', color: '#a77b52', mount: 'parede' },
  { id: 'paneleiro', name: 'Paneleiro', group: 'cozinha', kind: 'furniture', category: 'Armários', shape: 'cabinet', width: 0.6, depth: 0.55, height: 2.1, elevation: 0, materialId: 'movel_madeira', color: '#a77b52' },
  { id: 'balcao', name: 'Balcão', group: 'cozinha', kind: 'furniture', category: 'Armários', shape: 'cabinet', width: 0.8, depth: 0.55, height: 0.85, elevation: 0, materialId: 'movel_mdf', color: '#f4f4f2' },
  { id: 'nicho', name: 'Nicho', group: 'cozinha', kind: 'furniture', category: 'Armários', shape: 'shelf', width: 0.6, depth: 0.3, height: 0.35, elevation: 1.5, materialId: 'movel_madeira', color: '#a77b52', mount: 'parede' },
  // Quarto
  { id: 'cama_solteiro', name: 'Cama de solteiro', group: 'quarto', kind: 'furniture', category: 'Camas', shape: 'bed', width: 0.88, depth: 1.88, height: 0.5, elevation: 0, materialId: 'movel_tecido', color: '#e6e2da' },
  { id: 'cama_casal', name: 'Cama de casal', group: 'quarto', kind: 'furniture', category: 'Camas', shape: 'bed', width: 1.38, depth: 1.88, height: 0.5, elevation: 0, materialId: 'movel_tecido', color: '#e6e2da' },
  { id: 'cama_queen', name: 'Cama queen', group: 'quarto', kind: 'furniture', category: 'Camas', shape: 'bed', width: 1.58, depth: 1.98, height: 0.5, elevation: 0, materialId: 'movel_tecido', color: '#e6e2da' },
  { id: 'cama_king', name: 'Cama king', group: 'quarto', kind: 'furniture', category: 'Camas', shape: 'bed', width: 1.93, depth: 2.03, height: 0.5, elevation: 0, materialId: 'movel_tecido', color: '#e6e2da' },
  { id: 'guarda_roupa', name: 'Guarda-roupa', group: 'quarto', kind: 'furniture', category: 'Armazenamento', shape: 'cabinet', width: 1.8, depth: 0.55, height: 2.3, elevation: 0, materialId: 'movel_mdf', color: '#efebe3' },
  { id: 'criado_mudo', name: 'Criado-mudo', group: 'quarto', kind: 'furniture', category: 'Armazenamento', shape: 'cabinet', width: 0.45, depth: 0.4, height: 0.55, elevation: 0, materialId: 'movel_mdf', color: '#efebe3' },
  { id: 'cabeceira', name: 'Cabeceira', group: 'quarto', kind: 'furniture', category: 'Camas', shape: 'headboard', width: 1.6, depth: 0.06, height: 1.1, elevation: 0, materialId: 'movel_tecido', color: '#bcb2a5' },
  { id: 'comoda', name: 'Cômoda', group: 'quarto', kind: 'furniture', category: 'Armazenamento', shape: 'cabinet', width: 1.0, depth: 0.45, height: 0.85, elevation: 0, materialId: 'movel_mdf', color: '#efebe3' },
  { id: 'tv_quarto', name: 'Televisão (quarto)', group: 'quarto', kind: 'appliance', category: 'Eletrônicos', shape: 'tv', width: 0.97, depth: 0.06, height: 0.57, elevation: 1.1, materialId: 'movel_metal', color: '#151515', mount: 'parede' },
  { id: 'ar_condicionado', name: 'Ar-condicionado', group: 'quarto', kind: 'appliance', category: 'Climatização', shape: 'ac', width: 0.85, depth: 0.22, height: 0.3, elevation: 2.1, materialId: 'movel_mdf', color: '#f7f7f7', mount: 'parede' },
  // Banheiro
  { id: 'vaso', name: 'Vaso sanitário', group: 'banheiro', kind: 'furniture', category: 'Louças', shape: 'toilet', width: 0.38, depth: 0.65, height: 0.78, elevation: 0, materialId: 'movel_mdf', color: '#fafafa' },
  { id: 'pia_banheiro', name: 'Pia (banheiro)', group: 'banheiro', kind: 'furniture', category: 'Louças', shape: 'sink', width: 0.6, depth: 0.45, height: 0.85, elevation: 0, materialId: 'movel_mdf', color: '#fafafa' },
  { id: 'gabinete', name: 'Gabinete', group: 'banheiro', kind: 'furniture', category: 'Armazenamento', shape: 'cabinet', width: 0.6, depth: 0.45, height: 0.6, elevation: 0.2, materialId: 'movel_mdf', color: '#efebe3', mount: 'parede' },
  { id: 'espelho', name: 'Espelho', group: 'banheiro', kind: 'decor', category: 'Acessórios', shape: 'mirror', width: 0.6, depth: 0.02, height: 0.8, elevation: 1.1, materialId: 'movel_vidro', color: '#dfeef3', mount: 'parede' },
  { id: 'box', name: 'Box', group: 'banheiro', kind: 'furniture', category: 'Banho', shape: 'shower', width: 0.9, depth: 0.9, height: 1.9, elevation: 0, materialId: 'movel_vidro', color: '#cfe6ee' },
  { id: 'chuveiro', name: 'Chuveiro', group: 'banheiro', kind: 'appliance', category: 'Banho', shape: 'cylinder', width: 0.2, depth: 0.2, height: 0.1, elevation: 2.0, materialId: 'movel_metal', color: '#dddddd', mount: 'parede' },
  // Estrutural (portas, janelas, paredes e aberturas são criadas pelas ferramentas)
  { id: 'pilar', name: 'Pilar', group: 'estrutural', kind: 'structural', category: 'Estrutura', shape: 'pillar', width: 0.3, depth: 0.3, height: 2.6, elevation: 0, materialId: 'parede_pintura_fosca', color: '#e4e2dc' },
  // Iluminação
  { id: 'luminaria_central', name: 'Luminária central (plafon)', group: 'iluminacao', kind: 'lighting', category: 'Iluminação', shape: 'lamp', width: 0.3, depth: 0.3, height: 0.08, elevation: 2.5, materialId: 'movel_mdf', color: '#fafafa', mount: 'teto' },
  { id: 'luminaria_pendente', name: 'Pendente', group: 'iluminacao', kind: 'lighting', category: 'Iluminação', shape: 'lamp', width: 0.3, depth: 0.3, height: 0.25, elevation: 1.9, materialId: 'movel_metal', color: '#222222', mount: 'teto' },
  // Eletro / utilidades extras
  { id: 'roteador', name: 'Roteador', group: 'eletro', kind: 'appliance', category: 'Eletrônicos', shape: 'box', width: 0.2, depth: 0.15, height: 0.04, elevation: 0, materialId: 'movel_metal', color: '#1e1e1e' },
  { id: 'porta_temperos', name: 'Porta-temperos', group: 'utilidades', kind: 'decor', category: 'Utilidades', shape: 'shelf', width: 0.4, depth: 0.1, height: 0.4, elevation: 1.2, materialId: 'movel_madeira', color: '#a77b52', mount: 'parede' },
  { id: 'escorredor', name: 'Escorredor de louças', group: 'utilidades', kind: 'decor', category: 'Utilidades', shape: 'box', width: 0.45, depth: 0.35, height: 0.15, elevation: 0.85, materialId: 'movel_metal', color: '#d9d9d9', mount: 'bancada' },
  { id: 'galao_agua', name: 'Galão de água', group: 'utilidades', kind: 'decor', category: 'Utilidades', shape: 'cylinder', width: 0.28, depth: 0.28, height: 0.48, elevation: 0, materialId: 'movel_vidro', color: '#9fd0ea' },
  { id: 'movel_personalizado', name: 'Móvel personalizado', group: 'utilidades', kind: 'furniture', category: 'Personalizado', shape: 'box', width: 1.0, depth: 0.5, height: 0.8, elevation: 0, materialId: 'movel_mdf', color: '#d6d0c4' },
]

export function getCatalogEntry(id: string): CatalogEntry | undefined {
  return CATALOG.find((c) => c.id === id)
}

export function shapeOf(catalogId: string): Shape {
  return getCatalogEntry(catalogId)?.shape ?? 'box'
}

export const SOFA_TYPE_LABEL: Record<SofaParams['sofaType'], string> = {
  dois_lugares: 'Dois lugares',
  tres_lugares: 'Três lugares',
  L: 'Em L',
  chaise: 'Com chaise',
  retratil: 'Retrátil',
}

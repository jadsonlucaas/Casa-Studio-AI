/**
 * Modelo de dados do CASA STUDIO AI (versionado).
 *
 * Convenções:
 * - Todas as medidas internas estão em METROS (número de ponto flutuante).
 *   A unidade exibida (m, cm, mm) é apenas uma preferência de apresentação.
 * - Sistema de coordenadas da planta: X cresce para a direita, Y cresce para baixo
 *   (frente da residência na parte inferior da planta).
 * - Rotação em graus, sentido horário na planta.
 * - Cada elemento tem a "frente" voltada para +Y local (antes da rotação).
 */
import { z } from 'zod'

export const SCHEMA_VERSION = 1
export const EXPORT_FORMAT = 'casa-studio-ai/project'

export const PointSchema = z.object({ x: z.number().finite(), y: z.number().finite() })
export type Point = z.infer<typeof PointSchema>

/** Existência do elemento na residência real. */
export const ExistenceSchema = z.enum(['existente', 'planejado'])
export type Existence = z.infer<typeof ExistenceSchema>

/** Estado de confirmação de medidas/posição. */
export const ConfirmationSchema = z.enum(['confirmado', 'pendente', 'estimado'])
export type Confirmation = z.infer<typeof ConfirmationSchema>

/** Origem da informação. */
export const SourceSchema = z.enum(['informado_usuario', 'fotografia', 'estimativa', 'biblioteca', 'criado_usuario', 'importado'])
export type Source = z.infer<typeof SourceSchema>

export const VerificationSchema = z.object({
  /** Situação das dimensões. */
  dimensions: ConfirmationSchema,
  /** Situação da posição. */
  position: ConfirmationSchema,
  /** Campos específicos ainda pendentes (ex.: ["height"]). */
  pendingFields: z.array(z.string()).default([]),
  /** Observação livre sobre a origem/estimativa. */
  note: z.string().default(''),
})
export type Verification = z.infer<typeof VerificationSchema>

export const BaseEntitySchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  status: ExistenceSchema,
  verification: VerificationSchema,
  source: SourceSchema,
  visible: z.boolean(),
  locked: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

/** Acabamento aplicável a qualquer superfície. */
export const FinishSchema = z.object({
  materialId: z.string(),
  color: z.string(),
  /** 0 = fosco … 1 = muito brilhante */
  gloss: z.number().min(0).max(1),
  opacity: z.number().min(0).max(1),
  textureScale: z.number().positive(),
  /** Orientação da textura em graus. */
  textureRotation: z.number(),
})
export type Finish = z.infer<typeof FinishSchema>

export const WainscotSchema = z.object({
  height: z.number().positive(),
  finish: FinishSchema,
  heightConfirmation: ConfirmationSchema,
})
export type Wainscot = z.infer<typeof WainscotSchema>

export const WallFaceSchema = z.object({
  finish: FinishSchema,
  wainscot: WainscotSchema.nullable(),
})
export type WallFace = z.infer<typeof WallFaceSchema>

export const WallSchema = BaseEntitySchema.extend({
  type: z.literal('wall'),
  floorId: z.string(),
  /** Eixo da parede. */
  start: PointSchema,
  end: PointSchema,
  thickness: z.number().positive(),
  height: z.number().positive(),
  /** Faces relativas ao sentido início→fim (esquerda = lado com normal (-dy, dx)… ver geometry.wallNormal). */
  faces: z.object({ left: WallFaceSchema, right: WallFaceSchema }),
  /** Divisória (parede leve) ou parede estrutural. */
  partition: z.boolean().default(false),
})
export type Wall = z.infer<typeof WallSchema>

export const OpeningKindSchema = z.enum(['door', 'window', 'opening'])
export type OpeningKind = z.infer<typeof OpeningKindSchema>

export const OpeningSchema = BaseEntitySchema.extend({
  type: z.literal('opening'),
  kind: OpeningKindSchema,
  wallId: z.string(),
  /** Distância do início da parede até o CENTRO da abertura, ao longo do eixo. */
  offset: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  /** Peitoril (altura da base). Portas e passagens = 0. */
  sillHeight: z.number().min(0),
  /** Porta: lado da dobradiça e sentido de abertura. */
  hinge: z.enum(['start', 'end']).default('start'),
  swing: z.enum(['left', 'right']).default('left'),
  /**
   * Blindex (vidro temperado, sem moldura): presente = a porta/janela é de blindex,
   * com o modo de funcionamento. Ausente = esquadria comum.
   */
  blindex: z.enum(['abrir', 'correr', 'fixo']).optional(),
  /**
   * Porta de blindex com abertura no meio: duas folhas que se abrem a partir do centro
   * (de abrir: pivôs nas laterais; de correr: folhas centrais correm para os lados sobre fixas).
   * Ausente = automático (porta de abrir com 1,20 m ou mais já tem duas folhas).
   */
  centerOpening: z.boolean().optional(),
  finish: FinishSchema,
})
export type BlindexMode = 'abrir' | 'correr' | 'fixo'
export type Opening = z.infer<typeof OpeningSchema>

export const RoomSchema = BaseEntitySchema.extend({
  type: z.literal('room'),
  floorId: z.string(),
  polygon: z.array(PointSchema).min(3),
  floorFinish: FinishSchema,
  ceilingFinish: FinishSchema,
  /** Descrição textual de acabamentos (ex.: "Teto amadeirado com tabica"). */
  notes: z.string().default(''),
})
export type Room = z.infer<typeof RoomSchema>

export const ItemKindSchema = z.enum(['furniture', 'appliance', 'lighting', 'structural', 'decor'])
export type ItemKind = z.infer<typeof ItemKindSchema>

export const SofaParamsSchema = z.object({
  sofaType: z.enum(['dois_lugares', 'tres_lugares', 'L', 'chaise', 'retratil']),
  seats: z.number().int().min(1).max(8),
  armWidth: z.number().min(0),
  chaiseLength: z.number().min(0),
  chaiseSide: z.enum(['esquerda', 'direita']),
  /** Profundidade com o assento retrátil fechado (= depth). */
  closedDepth: z.number().positive(),
  /** Profundidade totalmente aberto. */
  openDepth: z.number().positive(),
  retractState: z.enum(['fechado', 'parcial', 'aberto']),
  fabric: z.string(),
})
export type SofaParams = z.infer<typeof SofaParamsSchema>

export const CabinetProposalSchema = z.object({
  /** Simulação da transformação da estante em cristaleira (PROPOSTA, não existente). */
  enabled: z.boolean(),
  glassDoor: z.boolean(),
  led: z.boolean(),
  orientation: z.enum(['vertical', 'horizontal']),
  books: z.number().int().min(0).max(60),
  glasses: z.number().int().min(0).max(60),
})
export type CabinetProposal = z.infer<typeof CabinetProposalSchema>

/** Formato da bancada: reta ou em L (com retorno num dos lados). */
export const CounterParamsSchema = z.object({
  layout: z.enum(['reta', 'L']),
  /** Comprimento total do retorno, medido da parede do fundo (≥ profundidade da bancada). */
  returnLength: z.number().positive(),
  /** Largura (profundidade) do retorno. */
  returnWidth: z.number().positive(),
  /** Lado do retorno, olhando de frente para a bancada. */
  side: z.enum(['esquerda', 'direita']),
})
export type CounterParams = z.infer<typeof CounterParamsSchema>

/** Nicho (vão aberto) num armário: medidas a partir do canto inferior esquerdo da frente. */
export const NicheSchema = z.object({
  /** Distância da lateral esquerda do armário até o nicho. */
  left: z.number().min(0),
  width: z.number().positive(),
  /** Altura da base do nicho, medida a partir da base do armário. */
  bottom: z.number().min(0),
  height: z.number().positive(),
})
export type Niche = z.infer<typeof NicheSchema>

export const ItemSchema = BaseEntitySchema.extend({
  type: z.literal('item'),
  kind: ItemKindSchema,
  /** Referência ao objeto da biblioteca (define a forma paramétrica). */
  catalogId: z.string(),
  category: z.string(),
  floorId: z.string(),
  position: PointSchema,
  /** Altura da base em relação ao piso. */
  elevation: z.number(),
  rotation: z.number(),
  width: z.number().positive(),
  depth: z.number().positive(),
  height: z.number().positive(),
  finish: FinishSchema,
  /** Acabamento descritivo (ex.: "inox escovado", "tampo amadeirado, estrutura dourada"). */
  finishLabel: z.string().default(''),
  /** Cor secundária (estrutura, pés, portas) — opcional. */
  accentColor: z.string().optional(),
  sofa: SofaParamsSchema.optional(),
  cabinetProposal: CabinetProposalSchema.optional(),
  /** Bancada: reta ou em L. Ausente = reta. */
  counter: CounterParamsSchema.optional(),
  /** Nicho aberto (armários). Ausente = armário fechado. */
  niche: NicheSchema.optional(),
  /** Cantos arredondados (mesas etc.) em metros. */
  cornerRadius: z.number().min(0).default(0),
})
export type Item = z.infer<typeof ItemSchema>

export const MeasurementSchema = z.object({
  id: z.string(),
  type: z.literal('measurement'),
  name: z.string(),
  a: PointSchema,
  b: PointSchema,
  createdAt: z.string(),
})
export type Measurement = z.infer<typeof MeasurementSchema>

/** Metadados da fotografia; o binário fica no IndexedDB (tabela images). */
export const ReferenceImageSchema = z.object({
  id: z.string(),
  type: z.literal('referenceImage'),
  name: z.string(),
  roomId: z.string().nullable(),
  mime: z.string(),
  size: z.number().int().min(0),
  createdAt: z.string(),
  updatedAt: z.string(),
})
export type ReferenceImage = z.infer<typeof ReferenceImageSchema>

export const FloorSchema = z.object({
  id: z.string(),
  type: z.literal('floor'),
  name: z.string(),
  elevation: z.number(),
  /** Pé-direito. */
  ceilingHeight: z.number().positive(),
  ceilingHeightConfirmation: ConfirmationSchema,
})
export type Floor = z.infer<typeof FloorSchema>

export const UnitSchema = z.enum(['m', 'cm', 'mm'])
export type Unit = z.infer<typeof UnitSchema>

export const ProjectSettingsSchema = z.object({
  unit: UnitSchema,
  /** Passo da grade em metros. */
  gridSize: z.number().positive(),
  showGrid: z.boolean(),
  snap: z.boolean(),
  showDimensions: z.boolean(),
  /** Bloqueio global da estrutura (paredes, aberturas e ambientes). */
  structureLocked: z.boolean(),
  defaultWallThickness: z.number().positive(),
  defaultWallHeight: z.number().positive(),
})
export type ProjectSettings = z.infer<typeof ProjectSettingsSchema>

export const LayoutVersionSchema = z.object({
  /** Projeto de origem quando este projeto é uma alternativa de layout. */
  parentProjectId: z.string().nullable(),
  label: z.string(),
})
export type LayoutVersion = z.infer<typeof LayoutVersionSchema>

export const ProjectSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  createdAt: z.string(),
  updatedAt: z.string(),
  layout: LayoutVersionSchema,
  settings: ProjectSettingsSchema,
  floors: z.array(FloorSchema).min(1),
  rooms: z.array(RoomSchema),
  walls: z.array(WallSchema),
  openings: z.array(OpeningSchema),
  items: z.array(ItemSchema),
  measurements: z.array(MeasurementSchema),
  referenceImages: z.array(ReferenceImageSchema),
})
export type Project = z.infer<typeof ProjectSchema>

export const ExportedImageSchema = z.object({
  id: z.string(),
  dataUrl: z.string().startsWith('data:'),
})

export const ExportFileSchema = z.object({
  format: z.literal(EXPORT_FORMAT),
  schemaVersion: z.number().int().positive(),
  exportedAt: z.string(),
  app: z.string(),
  project: z.unknown(),
  images: z.array(ExportedImageSchema).default([]),
})
export type ExportFile = z.infer<typeof ExportFileSchema>

export type Entity = Wall | Opening | Room | Item
export type EntityType = Entity['type'] | 'measurement'

/** Elemento é "provisório" quando qualquer medida/posição não está confirmada. */
export function isProvisional(e: { verification: Verification }): boolean {
  return e.verification.dimensions !== 'confirmado' || e.verification.position !== 'confirmado' || e.verification.pendingFields.length > 0
}

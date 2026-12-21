import { getCatalogEntry } from './catalog'
import { finishFrom } from './materials'
import {
  SCHEMA_VERSION,
  type Floor,
  type Item,
  type Opening,
  type OpeningKind,
  type BlindexMode,
  type Point,
  type Project,
  type ProjectSettings,
  type Room,
  type Source,
  type Verification,
  type Wall,
  type WallFace,
} from './schema'

export function uid(prefix = 'id'): string {
  const r = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36)
  return `${prefix}_${r}`
}

export const nowIso = () => new Date().toISOString()

export const confirmed = (): Verification => ({ dimensions: 'confirmado', position: 'confirmado', pendingFields: [], note: '' })
export const userCreated = (): Verification => ({ dimensions: 'confirmado', position: 'confirmado', pendingFields: [], note: 'Criado no editor.' })

export function defaultSettings(): ProjectSettings {
  return {
    unit: 'm',
    gridSize: 0.05,
    showGrid: true,
    snap: true,
    showDimensions: true,
    structureLocked: false,
    defaultWallThickness: 0.15,
    defaultWallHeight: 2.6,
  }
}

export function makeFloor(partial: Partial<Floor> = {}): Floor {
  return { id: uid('floor'), type: 'floor', name: 'Térreo', elevation: 0, ceilingHeight: 2.6, ceilingHeightConfirmation: 'confirmado', ...partial }
}

export function emptyProject(name: string): Project {
  const t = nowIso()
  return {
    schemaVersion: SCHEMA_VERSION,
    id: uid('proj'),
    name,
    description: '',
    createdAt: t,
    updatedAt: t,
    layout: { parentProjectId: null, label: 'Original' },
    settings: defaultSettings(),
    floors: [makeFloor()],
    rooms: [],
    walls: [],
    openings: [],
    items: [],
    measurements: [],
    referenceImages: [],
  }
}

const plainFace = (): WallFace => ({ finish: finishFrom('parede_pintura_fosca'), wainscot: null })

export function makeWall(p: {
  floorId: string
  start: Point
  end: Point
  thickness: number
  height: number
  name?: string
  status?: Wall['status']
  verification?: Verification
  source?: Source
  faces?: Wall['faces']
  partition?: boolean
}): Wall {
  const t = nowIso()
  return {
    id: uid('wall'),
    type: 'wall',
    name: p.name ?? 'Parede',
    status: p.status ?? 'existente',
    verification: p.verification ?? userCreated(),
    source: p.source ?? 'criado_usuario',
    visible: true,
    locked: false,
    createdAt: t,
    updatedAt: t,
    floorId: p.floorId,
    start: p.start,
    end: p.end,
    thickness: p.thickness,
    height: p.height,
    faces: p.faces ?? { left: plainFace(), right: plainFace() },
    partition: p.partition ?? false,
  }
}

export const OPENING_DEFAULTS: Record<OpeningKind, { name: string; width: number; height: number; sill: number; material: string }> = {
  door: { name: 'Porta', width: 0.8, height: 2.1, sill: 0, material: 'esquadria_madeira' },
  window: { name: 'Janela', width: 1.2, height: 1.0, sill: 1.1, material: 'esquadria_aluminio' },
  opening: { name: 'Passagem', width: 0.8, height: 2.1, sill: 0, material: 'parede_pintura_fosca' },
}

export function makeOpening(p: {
  kind: OpeningKind
  wallId: string
  offset: number
  width?: number
  height?: number
  sillHeight?: number
  name?: string
  status?: Opening['status']
  verification?: Verification
  source?: Source
  color?: string
  /** Porta/janela de blindex (vidro temperado) e seu modo. */
  blindex?: BlindexMode
}): Opening {
  const d = OPENING_DEFAULTS[p.kind]
  const glass = p.blindex && p.kind !== 'opening' ? p.blindex : undefined
  const t = nowIso()
  return {
    id: uid('open'),
    type: 'opening',
    kind: p.kind,
    name: p.name ?? d.name,
    status: p.status ?? 'planejado',
    verification: p.verification ?? userCreated(),
    source: p.source ?? 'criado_usuario',
    visible: true,
    locked: false,
    createdAt: t,
    updatedAt: t,
    wallId: p.wallId,
    offset: p.offset,
    width: p.width ?? d.width,
    height: p.height ?? d.height,
    sillHeight: p.sillHeight ?? d.sill,
    hinge: 'start',
    swing: 'left',
    ...(glass ? { blindex: glass } : {}),
    finish: finishFrom(glass ? 'esquadria_blindex' : d.material, p.color),
  }
}

export function makeRoom(p: {
  floorId: string
  name: string
  polygon: Point[]
  floorMaterial?: string
  floorColor?: string
  ceilingMaterial?: string
  ceilingColor?: string
  status?: Room['status']
  verification?: Verification
  source?: Source
  notes?: string
}): Room {
  const t = nowIso()
  return {
    id: uid('room'),
    type: 'room',
    name: p.name,
    status: p.status ?? 'existente',
    verification: p.verification ?? userCreated(),
    source: p.source ?? 'criado_usuario',
    visible: true,
    locked: false,
    createdAt: t,
    updatedAt: t,
    floorId: p.floorId,
    polygon: p.polygon,
    floorFinish: finishFrom(p.floorMaterial ?? 'piso_porcelanato_acetinado', p.floorColor),
    ceilingFinish: finishFrom(p.ceilingMaterial ?? 'teto_gesso', p.ceilingColor),
    notes: p.notes ?? '',
  }
}

/** Cria um item a partir da biblioteca. NÃO adiciona ao projeto automaticamente. */
export function makeItemFromCatalog(
  catalogId: string,
  floorId: string,
  position: Point,
  overrides: Partial<Omit<Item, 'id' | 'type'>> = {},
): Item {
  const c = getCatalogEntry(catalogId)
  if (!c) throw new Error(`Objeto de biblioteca desconhecido: ${catalogId}`)
  const t = nowIso()
  return {
    id: uid('item'),
    type: 'item',
    kind: c.kind,
    catalogId: c.id,
    category: c.category,
    name: c.name,
    status: 'planejado',
    verification: { dimensions: 'confirmado', position: 'confirmado', pendingFields: [], note: 'Modelo genérico da biblioteca (dimensões editáveis).' },
    source: 'biblioteca',
    visible: true,
    locked: false,
    createdAt: t,
    updatedAt: t,
    floorId,
    position,
    elevation: c.elevation,
    rotation: 0,
    width: c.width,
    depth: c.depth,
    height: c.height,
    finish: finishFrom(c.materialId, c.color),
    finishLabel: '',
    sofa: c.sofa ? structuredClone(c.sofa) : undefined,
    cabinetProposal: c.cabinetProposal ? structuredClone(c.cabinetProposal) : undefined,
    cornerRadius: c.cornerRadius ?? 0,
    ...overrides,
  }
}

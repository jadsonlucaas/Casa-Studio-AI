/**
 * Operações puras sobre o projeto. Cada função recebe um projeto e devolve
 * um NOVO projeto (imutável), o que permite histórico de desfazer/refazer
 * por instantâneos e, futuramente, operações estruturadas vindas da IA (Fase 3).
 */
import { nowIso, uid } from './factory'
import { roundMeters } from './units'
import { add, wallLength, wallDir, scale } from './geometry'
import type { Item, Measurement, Opening, Project, ReferenceImage, Room, Wall } from './schema'

export type EntityRef = { type: 'item' | 'wall' | 'opening' | 'room' | 'measurement'; id: string }

const touch = <T extends { updatedAt: string }>(e: T): T => ({ ...e, updatedAt: nowIso() })

function stamp(p: Project): Project {
  return { ...p, updatedAt: nowIso() }
}

export function isStructural(type: EntityRef['type']) {
  return type === 'wall' || type === 'opening' || type === 'room'
}

/* ------------------------------------------------------------------------------------------
 * Proteção estrutural NA CAMADA DE DOMÍNIO (não depende da interface).
 *
 * Elementos bloqueados (individualmente ou pela "estrutura bloqueada") não são alterados por
 * nenhuma operação comum: a função devolve o MESMO projeto, sem modificação. Vale para a web, o
 * app nativo e futuras integrações (ex.: IA), que usam estas mesmas funções.
 *
 * Mudanças em elementos protegidos só ocorrem com uma autorização explícita, criada por
 * `authorizeStructuralChange(motivo)` (uso restrito a migrações, restaurações e administração).
 * ---------------------------------------------------------------------------------------- */

const OVERRIDE_BRAND: unique symbol = Symbol('casa.structuralOverride')
export interface StructuralOverride {
  readonly [OVERRIDE_BRAND]: true
  readonly reason: string
}
export interface GuardOptions {
  override?: StructuralOverride
}

/** Autorização explícita e rastreável para alterar estruturas protegidas. */
export function authorizeStructuralChange(reason: string): StructuralOverride {
  if (!reason.trim()) throw new Error('Informe o motivo da alteração estrutural autorizada.')
  return Object.freeze({ [OVERRIDE_BRAND]: true as const, reason })
}
function isAuthorized(opts?: GuardOptions): boolean {
  return !!opts?.override && opts.override[OVERRIDE_BRAND] === true
}

/** Campos que podem mudar mesmo em elemento bloqueado (não alteram geometria nem acabamento). */
export const LOCK_EXEMPT_FIELDS: ReadonlySet<string> = new Set(['locked', 'visible', 'status', 'verification'])

/** Elemento pode ser modificado? (bloqueio individual + bloqueio global da estrutura + parede hospedeira) */
export function isEditable(p: Project, ref: EntityRef): boolean {
  if (ref.type === 'measurement') return true
  if (isStructural(ref.type) && p.settings.structureLocked) return false
  const e = findEntity(p, ref)
  if (!e || ('locked' in e && e.locked)) return false
  if (ref.type === 'opening') {
    // Mover/redimensionar uma abertura altera a parede: parede bloqueada protege suas aberturas.
    const wall = p.walls.find((w) => w.id === (e as Opening).wallId)
    if (wall?.locked) return false
  }
  return true
}

/** A alteração `patch` é permitida em `ref`? */
export function canModify(p: Project, ref: EntityRef, patch: object, opts?: GuardOptions): boolean {
  if (isAuthorized(opts)) return true
  const keys = Object.keys(patch)
  if (keys.length && keys.every((k) => LOCK_EXEMPT_FIELDS.has(k))) return !!findEntity(p, ref)
  return isEditable(p, ref)
}

/** Criação de estrutura (paredes, aberturas, ambientes) permitida? */
export function canAddStructure(p: Project, opts?: GuardOptions): boolean {
  return isAuthorized(opts) || !p.settings.structureLocked
}

export function findEntity(p: Project, ref: EntityRef): Item | Wall | Opening | Room | Measurement | undefined {
  switch (ref.type) {
    case 'item':
      return p.items.find((e) => e.id === ref.id)
    case 'wall':
      return p.walls.find((e) => e.id === ref.id)
    case 'opening':
      return p.openings.find((e) => e.id === ref.id)
    case 'room':
      return p.rooms.find((e) => e.id === ref.id)
    case 'measurement':
      return p.measurements.find((e) => e.id === ref.id)
  }
}

export function addItem(p: Project, item: Item): Project {
  return stamp({ ...p, items: [...p.items, item] })
}

/** Campos de identidade nunca mudam por atualização. */
function safePatch<T extends object>(patch: T): T {
  const { id: _id, type: _type, ...rest } = patch as T & { id?: unknown; type?: unknown }
  return rest as T
}

export function updateItem(p: Project, id: string, patch: Partial<Item>, opts?: GuardOptions): Project {
  if (!canModify(p, { type: 'item', id }, patch, opts)) return p
  const clean = safePatch(patch)
  return stamp({ ...p, items: p.items.map((i) => (i.id === id ? touch({ ...i, ...clean }) : i)) })
}

export function updateWall(p: Project, id: string, patch: Partial<Wall>, opts?: GuardOptions): Project {
  if (!canModify(p, { type: 'wall', id }, patch, opts)) return p
  const clean = safePatch(patch)
  return stamp({ ...p, walls: p.walls.map((w) => (w.id === id ? touch({ ...w, ...clean }) : w)) })
}

/** Altera o comprimento da parede mantendo o ponto inicial e a direção. */
export function setWallLength(p: Project, id: string, length: number, opts?: GuardOptions): Project {
  const w = p.walls.find((x) => x.id === id)
  if (!w || !(length > 0) || !Number.isFinite(length)) return p
  const end = add(w.start, scale(wallDir(w), length))
  return updateWall(p, id, { end: { x: roundMeters(end.x), y: roundMeters(end.y) } }, opts)
}

export function updateOpening(p: Project, id: string, patch: Partial<Opening>, opts?: GuardOptions): Project {
  if (!canModify(p, { type: 'opening', id }, patch, opts)) return p
  const clean = safePatch(patch)
  // Mudar a abertura de parede exige que a parede de destino também possa ser alterada.
  if (clean.wallId) {
    const dest = p.walls.find((w) => w.id === clean.wallId)
    if (!dest || (!isAuthorized(opts) && dest.locked)) return p
  }
  return stamp({ ...p, openings: p.openings.map((o) => (o.id === id ? touch({ ...o, ...clean }) : o)) })
}

export function updateRoom(p: Project, id: string, patch: Partial<Room>, opts?: GuardOptions): Project {
  if (!canModify(p, { type: 'room', id }, patch, opts)) return p
  const clean = safePatch(patch)
  return stamp({ ...p, rooms: p.rooms.map((r) => (r.id === id ? touch({ ...r, ...clean }) : r)) })
}

export function addWall(p: Project, wall: Wall, opts?: GuardOptions): Project {
  if (!canAddStructure(p, opts)) return p
  return stamp({ ...p, walls: [...p.walls, wall] })
}

export function addOpening(p: Project, o: Opening, opts?: GuardOptions): Project {
  if (!canAddStructure(p, opts)) return p
  const w = p.walls.find((x) => x.id === o.wallId)
  if (!w) return p
  if (w.locked && !isAuthorized(opts)) return p
  const L = wallLength(w)
  const width = Math.min(o.width, L)
  const offset = Math.min(Math.max(o.offset, width / 2), L - width / 2)
  return stamp({ ...p, openings: [...p.openings, { ...o, width, offset }] })
}

export function addRoom(p: Project, r: Room, opts?: GuardOptions): Project {
  if (!canAddStructure(p, opts)) return p
  return stamp({ ...p, rooms: [...p.rooms, r] })
}

export function addMeasurement(p: Project, m: Measurement): Project {
  return stamp({ ...p, measurements: [...p.measurements, m] })
}

/**
 * Remove elementos. Remover uma parede remove também suas aberturas.
 * Elementos protegidos são ignorados; uma parede com abertura protegida também não é removida.
 */
export function removeEntities(p: Project, refs: EntityRef[], opts?: GuardOptions): Project {
  const allowed = isAuthorized(opts)
    ? refs
    : refs.filter((r) => {
        if (!isEditable(p, r)) return false
        if (r.type === 'wall') return p.openings.every((o) => o.wallId !== r.id || !o.locked)
        return true
      })
  if (!allowed.length) return p
  refs = allowed
  const ids = (t: EntityRef['type']) => new Set(refs.filter((r) => r.type === t).map((r) => r.id))
  const items = ids('item')
  const walls = ids('wall')
  const openings = ids('opening')
  const rooms = ids('room')
  const meas = ids('measurement')
  return stamp({
    ...p,
    items: p.items.filter((i) => !items.has(i.id)),
    walls: p.walls.filter((w) => !walls.has(w.id)),
    openings: p.openings.filter((o) => !openings.has(o.id) && !walls.has(o.wallId)),
    rooms: p.rooms.filter((r) => !rooms.has(r.id)),
    measurements: p.measurements.filter((m) => !meas.has(m.id)),
    referenceImages: p.referenceImages.map((img) => (img.roomId && rooms.has(img.roomId) ? { ...img, roomId: null } : img)),
  })
}

/** Duplica itens/paredes com deslocamento. Retorna projeto e novas referências. */
export function duplicateEntities(p: Project, refs: EntityRef[], offset = 0.2, opts?: GuardOptions): { project: Project; created: EntityRef[] } {
  // Duplicar paredes/aberturas cria estrutura: não permitido com a estrutura bloqueada.
  if (!canAddStructure(p, opts)) refs = refs.filter((r) => !isStructural(r.type))
  // Abertura duplicada fica na mesma parede: exige parede alterável.
  refs = refs.filter((r) => r.type !== 'opening' || isAuthorized(opts) || !p.walls.find((w) => w.id === p.openings.find((o) => o.id === r.id)?.wallId)?.locked)
  if (!refs.length) return { project: p, created: [] }
  const created: EntityRef[] = []
  const t = nowIso()
  const newItems: Item[] = []
  const newWalls: Wall[] = []
  const newOpenings: Opening[] = []
  for (const r of refs) {
    if (r.type === 'item') {
      const it = p.items.find((i) => i.id === r.id)
      if (!it) continue
      const copy: Item = {
        ...structuredClone(it),
        id: uid('item'),
        name: `${it.name} (cópia)`,
        status: 'planejado',
        source: 'criado_usuario',
        locked: false,
        position: { x: roundMeters(it.position.x + offset), y: roundMeters(it.position.y + offset) },
        createdAt: t,
        updatedAt: t,
      }
      newItems.push(copy)
      created.push({ type: 'item', id: copy.id })
    } else if (r.type === 'wall') {
      const w = p.walls.find((i) => i.id === r.id)
      if (!w) continue
      const copy: Wall = {
        ...structuredClone(w),
        id: uid('wall'),
        name: `${w.name} (cópia)`,
        status: 'planejado',
        source: 'criado_usuario',
        locked: false,
        start: { x: w.start.x + offset, y: w.start.y + offset },
        end: { x: w.end.x + offset, y: w.end.y + offset },
        createdAt: t,
        updatedAt: t,
      }
      newWalls.push(copy)
      created.push({ type: 'wall', id: copy.id })
    } else if (r.type === 'opening') {
      const o = p.openings.find((i) => i.id === r.id)
      const w = o && p.walls.find((x) => x.id === o.wallId)
      if (!o || !w) continue
      const L = wallLength(w)
      const copy: Opening = {
        ...structuredClone(o),
        id: uid('open'),
        name: `${o.name} (cópia)`,
        status: 'planejado',
        source: 'criado_usuario',
        locked: false,
        offset: Math.min(L - o.width / 2, o.offset + o.width + 0.1),
        createdAt: t,
        updatedAt: t,
      }
      newOpenings.push(copy)
      created.push({ type: 'opening', id: copy.id })
    }
  }
  return {
    project: stamp({ ...p, items: [...p.items, ...newItems], walls: [...p.walls, ...newWalls], openings: [...p.openings, ...newOpenings] }),
    created,
  }
}

export function addReferenceImage(p: Project, img: ReferenceImage): Project {
  return stamp({ ...p, referenceImages: [...p.referenceImages, img] })
}

export function updateReferenceImage(p: Project, id: string, patch: Partial<ReferenceImage>): Project {
  return stamp({ ...p, referenceImages: p.referenceImages.map((i) => (i.id === id ? { ...i, ...patch, updatedAt: nowIso() } : i)) })
}

export function removeReferenceImage(p: Project, id: string): Project {
  return stamp({ ...p, referenceImages: p.referenceImages.filter((i) => i.id !== id) })
}

/** Cria uma cópia independente do projeto (novo ID). Usado para duplicar e para alternativas de layout. */
export function cloneProject(p: Project, name: string, asLayoutOf?: { parentId: string; label: string }): Project {
  const t = nowIso()
  const copy = structuredClone(p)
  return {
    ...copy,
    id: uid('proj'),
    name,
    createdAt: t,
    updatedAt: t,
    layout: asLayoutOf ? { parentProjectId: asLayoutOf.parentId, label: asLayoutOf.label } : { parentProjectId: null, label: 'Original' },
  }
}

/** Alinha itens selecionados. */
export function alignItems(p: Project, ids: string[], mode: 'left' | 'right' | 'top' | 'bottom' | 'centerX' | 'centerY'): Project {
  const items = p.items.filter((i) => ids.includes(i.id) && !i.locked)
  if (items.length < 2) return p
  const ref = items[0]
  let next = p
  for (const it of items.slice(1)) {
    const pos = { ...it.position }
    const halfW = (i: Item) => {
      const r = ((i.rotation % 180) + 180) % 180
      return (r > 45 && r < 135 ? i.depth : i.width) / 2
    }
    const halfH = (i: Item) => {
      const r = ((i.rotation % 180) + 180) % 180
      return (r > 45 && r < 135 ? i.width : i.depth) / 2
    }
    if (mode === 'left') pos.x = ref.position.x - halfW(ref) + halfW(it)
    if (mode === 'right') pos.x = ref.position.x + halfW(ref) - halfW(it)
    if (mode === 'top') pos.y = ref.position.y - halfH(ref) + halfH(it)
    if (mode === 'bottom') pos.y = ref.position.y + halfH(ref) - halfH(it)
    if (mode === 'centerX') pos.x = ref.position.x
    if (mode === 'centerY') pos.y = ref.position.y
    next = updateItem(next, it.id, { position: { x: roundMeters(pos.x), y: roundMeters(pos.y) } })
  }
  return next
}

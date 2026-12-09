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

/** Elemento pode ser modificado? (bloqueio individual + bloqueio global da estrutura) */
export function isEditable(p: Project, ref: EntityRef): boolean {
  if (ref.type === 'measurement') return true
  if (isStructural(ref.type) && p.settings.structureLocked) return false
  const e = findEntity(p, ref)
  return !!e && !('locked' in e && e.locked)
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

export function updateItem(p: Project, id: string, patch: Partial<Item>): Project {
  return stamp({ ...p, items: p.items.map((i) => (i.id === id ? touch({ ...i, ...patch }) : i)) })
}

export function updateWall(p: Project, id: string, patch: Partial<Wall>): Project {
  return stamp({ ...p, walls: p.walls.map((w) => (w.id === id ? touch({ ...w, ...patch }) : w)) })
}

/** Altera o comprimento da parede mantendo o ponto inicial e a direção. */
export function setWallLength(p: Project, id: string, length: number): Project {
  const w = p.walls.find((x) => x.id === id)
  if (!w || length <= 0) return p
  const end = add(w.start, scale(wallDir(w), length))
  return updateWall(p, id, { end: { x: roundMeters(end.x), y: roundMeters(end.y) } })
}

export function updateOpening(p: Project, id: string, patch: Partial<Opening>): Project {
  return stamp({ ...p, openings: p.openings.map((o) => (o.id === id ? touch({ ...o, ...patch }) : o)) })
}

export function updateRoom(p: Project, id: string, patch: Partial<Room>): Project {
  return stamp({ ...p, rooms: p.rooms.map((r) => (r.id === id ? touch({ ...r, ...patch }) : r)) })
}

export function addWall(p: Project, wall: Wall): Project {
  return stamp({ ...p, walls: [...p.walls, wall] })
}

export function addOpening(p: Project, o: Opening): Project {
  const w = p.walls.find((x) => x.id === o.wallId)
  if (!w) return p
  const L = wallLength(w)
  const width = Math.min(o.width, L)
  const offset = Math.min(Math.max(o.offset, width / 2), L - width / 2)
  return stamp({ ...p, openings: [...p.openings, { ...o, width, offset }] })
}

export function addRoom(p: Project, r: Room): Project {
  return stamp({ ...p, rooms: [...p.rooms, r] })
}

export function addMeasurement(p: Project, m: Measurement): Project {
  return stamp({ ...p, measurements: [...p.measurements, m] })
}

/** Remove elementos. Remover uma parede remove também suas aberturas. */
export function removeEntities(p: Project, refs: EntityRef[]): Project {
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
export function duplicateEntities(p: Project, refs: EntityRef[], offset = 0.2): { project: Project; created: EntityRef[] } {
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

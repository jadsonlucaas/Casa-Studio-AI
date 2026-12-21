import { shapeOf, type Shape } from '@shared/domain/catalog'
import { getMaterial } from '@shared/domain/materials'
import { BLINDEX_GLASS, blindexLeaves } from '@shared/domain/blindex'
import { itemLocalFootprint, wallDir, wallLength, wallNormal, wallSolidPieces } from '@shared/domain/geometry'
import type { Finish, Item, Point, Project } from '@shared/domain/schema'

/**
 * Conversão pura do projeto em primitivas 3D (caixas, cilindros e prismas).
 * Mesma fonte de dados da planta 2D: nada de geometria duplicada no armazenamento.
 * Convenção: planta (x, y) → cena (x, z); altura no eixo y; rotação da planta (horária) → rotação -θ em y.
 */
export interface MatSpec {
  color: string
  roughness: number
  metalness: number
  opacity: number
}

export interface BoxPrim {
  kind: 'box'
  key: string
  /** centro na cena */
  position: [number, number, number]
  size: [number, number, number]
  rotationY: number
  mat: MatSpec
}

export interface CylPrim {
  kind: 'cyl'
  key: string
  position: [number, number, number]
  radius: number
  height: number
  mat: MatSpec
}

export interface PrismPrim {
  kind: 'prism'
  key: string
  /** polígono local (planta), extrudado de y0 a y1 */
  polygon: Point[]
  y0: number
  y1: number
  mat: MatSpec
}

export type Prim = BoxPrim | CylPrim | PrismPrim

export function matOf(f: Finish): MatSpec {
  const m = getMaterial(f.materialId)
  return { color: f.color, roughness: Math.max(0.08, 1 - f.gloss * 0.85), metalness: m.metalness, opacity: f.opacity }
}

const plain = (color: string, gloss = 0.2, opacity = 1): MatSpec => ({ color, roughness: 1 - gloss * 0.85, metalness: 0, opacity })

/** Peças sólidas das paredes (com recortes das aberturas) e barrados. */
export function wallPrims(p: Project): Prim[] {
  const out: Prim[] = []
  for (const w of p.walls) {
    if (!w.visible) continue
    const d = wallDir(w)
    const n = wallNormal(w)
    const rotY = -Math.atan2(d.y, d.x)
    const pieces = wallSolidPieces(w, p.openings)
    const mat = matOf(w.faces.left.finish)
    pieces.forEach((pc, i) => {
      const u = (pc.u0 + pc.u1) / 2
      out.push({
        kind: 'box',
        key: `${w.id}-p${i}`,
        position: [w.start.x + d.x * u, (pc.v0 + pc.v1) / 2, w.start.y + d.y * u],
        size: [pc.u1 - pc.u0, pc.v1 - pc.v0, w.thickness],
        rotationY: rotY,
        mat,
      })
    })
    for (const side of ['left', 'right'] as const) {
      const ws = w.faces[side].wainscot
      if (!ws) continue
      const s = side === 'left' ? 1 : -1
      const off = w.thickness / 2 + 0.006
      pieces.forEach((pc, i) => {
        if (pc.v0 >= ws.height) return
        const v1 = Math.min(pc.v1, ws.height)
        const u = (pc.u0 + pc.u1) / 2
        out.push({
          kind: 'box',
          key: `${w.id}-${side}-w${i}`,
          position: [w.start.x + d.x * u + n.x * off * s, (pc.v0 + v1) / 2, w.start.y + d.y * u + n.y * off * s],
          size: [pc.u1 - pc.u0, v1 - pc.v0, 0.01],
          rotationY: rotY,
          mat: matOf(ws.finish),
        })
      })
    }
  }
  // Portas (folha fechada) e janelas (vidro)
  for (const o of p.openings) {
    const w = p.walls.find((x) => x.id === o.wallId)
    if (!w || !w.visible || !o.visible || o.kind === 'opening') continue
    const d = wallDir(w)
    const L = wallLength(w)
    const u = Math.min(Math.max(o.offset, o.width / 2), L - o.width / 2)
    const h = Math.min(o.height, w.height - o.sillHeight)
    if (o.blindex) {
      // Blindex: folhas de vidro temperado (de correr em dois trilhos).
      for (const [i, l] of blindexLeaves(o.kind, o.blindex, o.width).entries()) {
        const n = wallNormal(w)
        const c = u + l.u
        out.push({
          kind: 'box',
          key: `${o.id}-glass${i}`,
          position: [w.start.x + d.x * c + n.x * l.z, o.sillHeight + h / 2, w.start.y + d.y * c + n.y * l.z],
          size: [l.width, h - 0.01, BLINDEX_GLASS],
          rotationY: -Math.atan2(d.y, d.x),
          mat: matOf(o.finish),
        })
      }
      continue
    }
    out.push({
      kind: 'box',
      key: `${o.id}-leaf`,
      position: [w.start.x + d.x * u, o.sillHeight + h / 2, w.start.y + d.y * u],
      size: [o.width - 0.02, h - 0.01, o.kind === 'window' ? 0.02 : 0.04],
      rotationY: -Math.atan2(d.y, d.x),
      mat: o.kind === 'window' ? plain('#bcd9e6', 0.95, 0.35) : matOf(o.finish),
    })
  }
  return out
}

/** Primitivas paramétricas de um item, em coordenadas LOCAIS (origem no centro, base no piso local). */
export function itemPrims(item: Item): Prim[] {
  const shape: Shape = shapeOf(item.catalogId)
  const w = item.width
  const D = item.depth
  const H = item.height
  const m = matOf(item.finish)
  const accent = item.accentColor ? plain(item.accentColor, 0.4) : { ...m, color: shadeHex(m.color, -0.25) }
  const box = (key: string, cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, mat = m): BoxPrim => ({
    kind: 'box',
    key,
    position: [cx, cy, cz],
    size: [Math.max(0.005, sx), Math.max(0.005, sy), Math.max(0.005, sz)],
    rotationY: 0,
    mat,
  })
  switch (shape) {
    case 'sofa': {
      const fp = itemLocalFootprint(item)
      const seatH = Math.min(0.45, H * 0.5)
      const backT = Math.min(0.22, D * 0.25)
      const fpDepth = Math.max(...fp.map((q) => q.y)) - Math.min(...fp.map((q) => q.y))
      const top = -fpDepth / 2
      const arm = item.sofa?.armWidth ?? 0.2
      return [
        { kind: 'prism', key: 'seat', polygon: fp, y0: 0, y1: seatH, mat: m },
        box('back', 0, (seatH + H) / 2, top + backT / 2, w, H - seatH, backT),
        box('armL', -w / 2 + arm / 2, seatH + 0.1, top + D / 2, arm, 0.2, D),
        box('armR', w / 2 - arm / 2, seatH + 0.1, top + D / 2, arm, 0.2, D),
      ]
    }
    case 'table': {
      const t = 0.04
      const leg = 0.05
      const prims: Prim[] = [box('top', 0, H - t / 2, 0, w, t, D)]
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        prims.push(box(`leg${sx}${sz}`, sx * (w / 2 - leg), (H - t) / 2, sz * (D / 2 - leg), leg, H - t, leg, accent))
      return prims
    }
    case 'chair':
      return [
        box('seat', 0, 0.45, 0.03, w, 0.05, D - 0.06),
        box('back', 0, (0.45 + H) / 2, -D / 2 + 0.03, w, H - 0.45, 0.04),
        box('base', 0, 0.21, 0.03, w * 0.85, 0.42, D * 0.8, accent),
      ]
    case 'armchair':
      return [
        box('seat', 0, 0.22, 0.05, w, 0.44, D - 0.1),
        box('back', 0, (0.44 + H) / 2, -D / 2 + 0.08, w, H - 0.44, 0.16),
        box('armL', -w / 2 + 0.08, 0.55, 0, 0.16, 0.22, D),
        box('armR', w / 2 - 0.08, 0.55, 0, 0.16, 0.22, D),
      ]
    case 'bed':
      return [
        box('base', 0, H * 0.4, 0, w, H * 0.8, D, accent),
        box('mattress', 0, H * 0.9, 0.02, w - 0.04, H * 0.25, D - 0.08, plain('#f2f0ea', 0.05)),
        box('pillow', 0, H + 0.06, -D / 2 + 0.25, w * 0.8, 0.1, 0.35, plain('#ffffff', 0.05)),
      ]
    case 'lamp':
    case 'cylinder':
      return [
        {
          kind: 'cyl',
          key: 'c',
          position: [0, H / 2, 0],
          radius: Math.max(w, D) / 2,
          height: H,
          mat: shape === 'lamp' ? { ...m, color: '#fff8e1' } : m,
        },
      ]
    case 'tv':
      return [box('screen', 0, H / 2, 0, w, H, D, plain('#111111', 0.8))]
    case 'sink':
      return [box('cab', 0, (H - 0.04) / 2, 0, w, H - 0.04, D, accent), box('top', 0, H - 0.02, 0, w, 0.04, D)]
    case 'basin':
      // Cuba de embutir: base no topo do tampo; visão simplificada (aba + abertura escura).
      return [
        box('rim', 0, 0.0015, 0, w, 0.003, D),
        box('bowl', 0, 0.004, 0, Math.max(0.02, w - 0.03), 0.002, Math.max(0.02, D - 0.03), plain('#55585b', 0.4)),
      ]
    case 'fridge':
      return [box('body', 0, H / 2, 0, w, H, D), box('line', 0, H * 0.62, D / 2 + 0.002, w * 0.98, 0.01, 0.004, plain('#555555'))]
    case 'shelf': {
      const prims: Prim[] = [box('body', 0, H / 2, 0, w, H, D)]
      if (item.cabinetProposal?.enabled && item.cabinetProposal.glassDoor)
        prims.push(box('glass', 0, H / 2, D / 2 + 0.005, w * 0.96, H * 0.96, 0.01, plain('#cfe6ee', 0.95, 0.3)))
      return prims
    }
    default:
      return [box('body', 0, H / 2, 0, w, H, D)]
  }
}

function shadeHex(hex: string, f: number) {
  const h = hex.replace('#', '')
  const full =
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h
  const n = parseInt(full, 16)
  const ch = (v: number) => Math.round(Math.min(255, Math.max(0, f < 0 ? v * (1 + f) : v + (255 - v) * f)))
  return `#${((1 << 24) | (ch((n >> 16) & 255) << 16) | (ch((n >> 8) & 255) << 8) | ch(n & 255)).toString(16).slice(1)}`
}

/** Centro e raio aproximados da cena (para posicionar a câmera). */
export function sceneExtent(p: Project) {
  const pts = [...p.walls.flatMap((w) => [w.start, w.end]), ...p.rooms.flatMap((r) => r.polygon)]
  if (!pts.length) return { cx: 0, cz: 0, radius: 5 }
  const xs = pts.map((q) => q.x)
  const zs = pts.map((q) => q.y)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, radius: Math.max(2, Math.hypot(maxX - minX, maxZ - minZ) / 2) }
}

/**
 * "Alinhar casa": endireita e encaixa as paredes desenhadas à mão, para que os cantos se fechem
 * (sem frestas no 3D) e as paredes fiquem alinhadas com a estrutura existente.
 *
 * Regras de fidelidade:
 *  - Paredes da residência informadas pelo usuário (posição confirmada) e paredes bloqueadas são
 *    ÂNCORAS: nunca se movem. Assim as medidas confirmadas (sala, cozinha) não mudam.
 *  - Com a estrutura bloqueada nada é alterado.
 *  - Só ajustes pequenos (tolerâncias abaixo); paredes inclinadas de propósito ficam como estão.
 *  - Aberturas permanecem no mesmo lugar (o deslocamento ao longo da parede é recalculado).
 *
 * Função pura: devolve um novo projeto (o desfazer do editor volta ao estado anterior).
 */
import { roundMeters } from './units'
import { canModify, updateOpening, updateWall } from './operations'
import { wallLength, projectOnWall } from './geometry'
import type { Point, Project, Wall } from './schema'

export interface AlignOptions {
  /** Inclinação máxima (graus) para considerar a parede "quase" horizontal/vertical. */
  angleTol: number
  /** Diferença máxima (m) entre eixos paralelos para serem alinhados na mesma linha. */
  lineTol: number
  /** Distância máxima (m) para encaixar a ponta de uma parede em outra. */
  snapTol: number
}

export const DEFAULT_ALIGN_OPTIONS: AlignOptions = { angleTol: 8, lineTol: 0.12, snapTol: 0.3 }

export interface AlignResult {
  project: Project
  /** Paredes alteradas. */
  changedWallIds: string[]
  /** Maior deslocamento de uma ponta de parede (m). */
  maxShift: number
}

type Orient = 'h' | 'v' | 'o'
interface W {
  wall: Wall
  orient: Orient
  movable: boolean
  s: Point
  e: Point
}

const EPS = 1e-4

/** Parede que serve de referência e nunca é movida pelo alinhamento. */
export function isAlignAnchor(p: Project, w: Wall): boolean {
  if (w.locked) return true
  if (!canModify(p, { type: 'wall', id: w.id }, { start: w.start })) return true
  // Abertura bloqueada prende a parede onde está.
  if (p.openings.some((o) => o.wallId === w.id && o.locked)) return true
  return w.source === 'informado_usuario' && w.verification.position === 'confirmado'
}

function orientOf(w: Wall, tol: number): Orient {
  const a = Math.abs((Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x) * 180) / Math.PI) % 180
  if (a <= tol || a >= 180 - tol) return 'h'
  if (Math.abs(a - 90) <= tol) return 'v'
  return 'o'
}

/** Coordenada do eixo (y das horizontais, x das verticais). */
const axisOf = (w: W) => (w.orient === 'h' ? w.s.y : w.s.x)
/** Coordenada ao longo da parede. */
const along = (w: W, pt: Point) => (w.orient === 'h' ? pt.x : pt.y)
const setAxis = (w: W, v: number) => {
  if (w.orient === 'h') {
    w.s = { ...w.s, y: v }
    w.e = { ...w.e, y: v }
  } else {
    w.s = { ...w.s, x: v }
    w.e = { ...w.e, x: v }
  }
}
const setAlong = (w: W, which: 's' | 'e', v: number) => {
  w[which] = w.orient === 'h' ? { ...w[which], x: v } : { ...w[which], y: v }
}

/** O retângulo da parede (horizontal/vertical) contém o ponto? */
function covers(w: W, pt: Point): boolean {
  const half = w.wall.thickness / 2
  const [a0, a1] = [along(w, w.s), along(w, w.e)].sort((a, b) => a - b)
  const u = along(w, pt)
  const c = w.orient === 'h' ? pt.y : pt.x
  return u > a0 + EPS && u < a1 - EPS && Math.abs(c - axisOf(w)) < half - EPS
}

export function alignHouse(p: Project, options: Partial<AlignOptions> = {}): AlignResult {
  const o = { ...DEFAULT_ALIGN_OPTIONS, ...options }
  const none: AlignResult = { project: p, changedWallIds: [], maxShift: 0 }
  if (p.settings.structureLocked) return none

  const ws: W[] = p.walls.map((wall) => ({ wall, orient: orientOf(wall, o.angleTol), movable: !isAlignAnchor(p, wall), s: { ...wall.start }, e: { ...wall.end } }))
  const ortho = ws.filter((w) => w.orient !== 'o')
  const movable = ortho.filter((w) => w.movable)
  if (!movable.length) return none

  // 1) Endireitar: parede quase reta fica exatamente horizontal/vertical (eixo = média das pontas).
  for (const w of movable) {
    const v = w.orient === 'h' ? (w.s.y + w.e.y) / 2 : (w.s.x + w.e.x) / 2
    setAxis(w, v)
  }

  // 2) Alinhar eixos paralelos próximos: primeiro com as âncoras; depois entre si (média do grupo).
  for (const orient of ['h', 'v'] as const) {
    const anchors = ortho.filter((w) => !w.movable && w.orient === orient).map(axisOf)
    const free: W[] = []
    for (const w of movable.filter((x) => x.orient === orient)) {
      const a = axisOf(w)
      let best: number | null = null
      for (const c of anchors) if (Math.abs(c - a) <= o.lineTol && (best === null || Math.abs(c - a) < Math.abs(best - a))) best = c
      if (best !== null) setAxis(w, best)
      else free.push(w)
    }
    free.sort((a, b) => axisOf(a) - axisOf(b))
    let group: W[] = []
    const flush = () => {
      if (group.length > 1) {
        const mean = group.reduce((acc, w) => acc + axisOf(w), 0) / group.length
        for (const w of group) setAxis(w, mean)
      }
      group = []
    }
    for (const w of free) {
      if (group.length && axisOf(w) - axisOf(group[0]) > o.lineTol) flush()
      group.push(w)
    }
    flush()
  }

  // 3) Encaixar as pontas: na face de uma parede perpendicular (canto ou "T") ou na ponta de uma
  //    parede alinhada (emenda). Emendas têm preferência.
  for (const w of movable) {
    for (const which of ['s', 'e'] as const) {
      const pt = w[which]
      const other = which === 's' ? w.e : w.s
      const dirSign = Math.sign(along(w, pt) - along(w, other)) || 1
      let target: number | null = null
      let bestScore = Infinity
      for (const x of ortho) {
        if (x === w) continue
        if (x.orient !== w.orient) {
          // Perpendicular: a ponta precisa estar ao lado do trecho da outra parede.
          const lo = Math.min(along(x, x.s), along(x, x.e)) - o.snapTol
          const hi = Math.max(along(x, x.s), along(x, x.e)) + o.snapTol
          const cross = axisOf(w)
          if (cross < lo || cross > hi) continue
          if (Math.abs(along(w, pt) - axisOf(x)) > o.snapTol + x.wall.thickness / 2) continue
          // Face da outra parede voltada para esta (sem sobrepor as paredes).
          const face = axisOf(x) - dirSign * (x.wall.thickness / 2)
          const d = Math.abs(along(w, pt) - face)
          if (d <= o.snapTol && d < bestScore) {
            bestScore = d
            target = face
          }
        } else if (Math.abs(axisOf(x) - axisOf(w)) < EPS) {
          // Colinear: junta à ponta mais próxima da outra parede, se ela estiver "à frente".
          for (const q of [x.s, x.e]) {
            const d = Math.abs(along(w, pt) - along(x, q))
            const ahead = (along(x, q) - along(w, other)) * dirSign > 0
            const score = d - o.snapTol // preferência sobre o encaixe perpendicular
            if (ahead && d <= o.snapTol && score < bestScore) {
              bestScore = score
              target = along(x, q)
            }
          }
        }
      }
      if (target !== null && Math.abs(target - along(w, other)) > 0.05) setAlong(w, which, target)
    }
  }

  // 4) Fechar cantos em "L": quando as duas paredes param uma na face da outra, sobra um quadrado
  //    vazio no canto (a fresta). A parede horizontal avança até a face externa da vertical (mesma
  //    convenção das paredes da casa); se ela for âncora, a vertical é que avança.
  const hs = ortho.filter((w) => w.orient === 'h')
  const vs = ortho.filter((w) => w.orient === 'v')
  for (const h of hs) {
    for (const v of vs) {
      if (!h.movable && !v.movable) continue
      for (const hw of ['s', 'e'] as const) {
        const hOther = hw === 's' ? h.e : h.s
        const sh = Math.sign(h[hw].x - hOther.x) || 1
        if (Math.abs(h[hw].x - (v.s.x - sh * (v.wall.thickness / 2))) > EPS) continue
        for (const vw of ['s', 'e'] as const) {
          const vOther = vw === 's' ? v.e : v.s
          const sv = Math.sign(v[vw].y - vOther.y) || 1
          if (Math.abs(v[vw].y - (h.s.y - sv * (h.wall.thickness / 2))) > EPS) continue
          // Canto já coberto por outra parede (ex.: emenda com a parede da casa)?
          if (ortho.some((z) => z !== h && z !== v && covers(z, { x: v.s.x, y: h.s.y }))) continue
          if (h.movable) setAlong(h, hw, v.s.x + sh * (v.wall.thickness / 2))
          else setAlong(v, vw, h.s.y + sv * (h.wall.thickness / 2))
        }
      }
    }
  }

  // 5) Aplicar (arredondado ao milímetro), mantendo as aberturas no mesmo lugar.
  let next = p
  const changed: string[] = []
  let maxShift = 0
  for (const w of movable) {
    const start = { x: roundMeters(w.s.x), y: roundMeters(w.s.y) }
    const end = { x: roundMeters(w.e.x), y: roundMeters(w.e.y) }
    const ds = Math.hypot(start.x - w.wall.start.x, start.y - w.wall.start.y)
    const de = Math.hypot(end.x - w.wall.end.x, end.y - w.wall.end.y)
    if (ds < 5e-4 && de < 5e-4) continue
    if (Math.hypot(end.x - start.x, end.y - start.y) < 0.05) continue
    maxShift = Math.max(maxShift, ds, de)
    next = updateWall(next, w.wall.id, { start, end })
    const moved = next.walls.find((x) => x.id === w.wall.id)!
    const L = wallLength(moved)
    for (const op of p.openings.filter((x) => x.wallId === w.wall.id)) {
      const old = w.wall
      const L0 = wallLength(old) || 1
      const center = { x: old.start.x + ((old.end.x - old.start.x) * op.offset) / L0, y: old.start.y + ((old.end.y - old.start.y) * op.offset) / L0 }
      const half = Math.min(op.width, L) / 2
      const offset = roundMeters(Math.min(Math.max(projectOnWall(moved, center).t, half), L - half))
      if (Math.abs(offset - op.offset) > 5e-4) next = updateOpening(next, op.id, { offset })
    }
    changed.push(w.wall.id)
  }
  return changed.length ? { project: next, changedWallIds: changed, maxShift } : none
}

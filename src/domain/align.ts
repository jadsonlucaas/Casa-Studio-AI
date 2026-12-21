/**
 * "Alinhar casa": endireita e encaixa as paredes desenhadas à mão, para que os cantos se fechem
 * (sem frestas no 3D) e as paredes fiquem alinhadas com a estrutura existente.
 *
 * Regras de fidelidade:
 *  - Paredes da residência informadas pelo usuário (posição confirmada) e paredes bloqueadas são
 *    ÂNCORAS: nunca se movem. Assim as medidas confirmadas (sala, cozinha) não mudam.
 *  - Com a estrutura bloqueada nada é alterado.
 *  - Só ajustes pequenos (tolerâncias abaixo); paredes inclinadas de propósito ficam como estão.
 *  - Aberturas permanecem no mesmo lugar (o deslocamento ao longo da parede é recalculado) e,
 *    se ficarem a poucos centímetros de um canto (sobra de parede de 1–5 cm ou invadindo a
 *    parede vizinha), encostam na face dessa parede. A largura nunca muda.
 *  - Móveis quase retos (até alguns graus fora) ficam exatamente a 0°/90°/180°/270°. Posição e
 *    medidas dos móveis nunca mudam.
 *
 * Função pura: devolve um novo projeto (o desfazer do editor volta ao estado anterior).
 */
import { roundMeters } from './units'
import { canModify, updateItem, updateOpening, updateWall } from './operations'
import { wallLength, projectOnWall } from './geometry'
import type { Opening, Point, Project, Wall } from './schema'

export interface AlignOptions {
  /** Inclinação máxima (graus) para considerar a parede "quase" horizontal/vertical. */
  angleTol: number
  /** Diferença máxima (m) entre eixos paralelos para serem alinhados na mesma linha. */
  lineTol: number
  /** Distância máxima (m) para encaixar a ponta de uma parede em outra. */
  snapTol: number
  /** Sobra (ou invasão) máxima (m) entre uma abertura e o canto para encostá-la na parede vizinha. */
  openingTol: number
}

export const DEFAULT_ALIGN_OPTIONS: AlignOptions = { angleTol: 8, lineTol: 0.12, snapTol: 0.3, openingTol: 0.05 }

export interface AlignResult {
  project: Project
  /** Paredes alteradas. */
  changedWallIds: string[]
  /** Portas, janelas e passagens encostadas no canto. */
  changedOpeningIds: string[]
  /** Móveis endireitados (só a rotação). */
  changedItemIds: string[]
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
  const none: AlignResult = { project: p, changedWallIds: [], changedOpeningIds: [], changedItemIds: [], maxShift: 0 }
  if (p.settings.structureLocked) return none

  const walls = alignWalls(p, o)
  const openings = alignOpenings(walls.project, o)
  const items = straightenItems(openings.project, o.angleTol)
  const result: AlignResult = {
    project: items.project,
    changedWallIds: walls.changed,
    changedOpeningIds: openings.changed,
    changedItemIds: items.changed,
    maxShift: walls.maxShift,
  }
  return result.changedWallIds.length || result.changedOpeningIds.length || result.changedItemIds.length ? result : none
}

function alignWalls(p: Project, o: AlignOptions): { project: Project; changed: string[]; maxShift: number } {
  const none = { project: p, changed: [], maxShift: 0 }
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
    // Paredes da casa perpendiculares indicam onde deveria haver uma parede: a ponta delas é a face
    // (ou a face externa) da parede que as encontra. Ex.: a divisória da sala termina em x = 0, então
    // a parede desenhada ali tem o eixo em x = −0,075 (sem invadir a sala de 3,00 m).
    const ends = ortho.filter((w) => !w.movable && w.orient !== orient && w.orient !== 'o')
    const free: W[] = []
    for (const w of movable.filter((x) => x.orient === orient)) {
      const a = axisOf(w)
      const half = w.wall.thickness / 2
      const lo = Math.min(along(w, w.s), along(w, w.e)) - o.snapTol
      const hi = Math.max(along(w, w.s), along(w, w.e)) + o.snapTol
      const implied: number[] = []
      for (const x of ends) {
        if (axisOf(x) < lo || axisOf(x) > hi) continue
        for (const q of [x.s, x.e]) implied.push(along(x, q) - half, along(x, q) + half)
      }
      let best: number | null = null
      for (const c of [...anchors, ...implied]) if (Math.abs(c - a) <= o.lineTol && (best === null || Math.abs(c - a) < Math.abs(best - a))) best = c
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
  return changed.length ? { project: next, changed, maxShift } : none
}

/** Abertura que o alinhamento não pode deslocar. */
function isOpeningFixed(op: Opening): boolean {
  return !!op.locked || (op.source === 'informado_usuario' && op.verification.position === 'confirmado')
}

/**
 * 6) Encostar aberturas no canto: se entre a porta/janela e a parede vizinha sobra um toco de
 *    parede de poucos centímetros, ou se a abertura invade a parede vizinha, ela desliza ao longo
 *    da própria parede até a face da vizinha. A largura não muda.
 */
function alignOpenings(p: Project, o: AlignOptions): { project: Project; changed: string[] } {
  let next = p
  const changed: string[] = []
  const ortho = p.walls.map((wall) => ({ wall, orient: orientOf(wall, 0.01) })).filter((x) => x.orient !== 'o')
  for (const op of p.openings) {
    if (isOpeningFixed(op)) continue
    const host = ortho.find((x) => x.wall.id === op.wallId)
    if (!host) continue
    const w = host.wall
    const L = wallLength(w)
    if (op.width >= L) continue
    const h = host.orient
    const dir = Math.sign(h === 'h' ? w.end.x - w.start.x : w.end.y - w.start.y) || 1
    const s0 = h === 'h' ? w.start.x : w.start.y
    const axis = h === 'h' ? w.start.y : w.start.x
    const toOffset = (c: number) => (c - s0) * dir
    // Trechos (em coordenada de "offset") ocupados por paredes perpendiculares que cruzam esta.
    const bodies: [number, number][] = [
      [-Infinity, 0],
      [L, Infinity],
    ]
    for (const x of ortho) {
      if (x.orient === h || x.wall.id === w.id) continue
      const xa = x.orient === 'h' ? [x.wall.start.x, x.wall.end.x] : [x.wall.start.y, x.wall.end.y]
      if (axis < Math.min(...xa) - w.thickness / 2 - EPS || axis > Math.max(...xa) + w.thickness / 2 + EPS) continue
      const c = x.orient === 'h' ? x.wall.start.y : x.wall.start.x
      const f = [toOffset(c - x.wall.thickness / 2), toOffset(c + x.wall.thickness / 2)].sort((a, b) => a - b) as [number, number]
      bodies.push(f)
    }
    const center = op.offset
    if (bodies.some(([a, b]) => center > a + EPS && center < b - EPS)) continue
    const lo = Math.max(...bodies.filter(([, b]) => b <= center + EPS).map(([, b]) => b))
    const hi = Math.min(...bodies.filter(([a]) => a >= center - EPS).map(([a]) => a))
    const a = center - op.width / 2
    const b = center + op.width / 2
    const dLo = a - lo // > 0: sobra de parede; < 0: invade a parede vizinha
    const dHi = hi - b
    const near = (d: number) => Math.abs(d) <= o.openingTol
    let offset = center
    if (hi - lo < op.width - 5e-4) {
      // Não cabe inteira no vão: centraliza, se as duas pontas estiverem perto.
      if (near(dLo) && near(dHi)) offset = (lo + hi) / 2
    } else {
      const opts: number[] = []
      if (near(dLo) && Math.abs(dLo) > 5e-4) opts.push(-dLo)
      if (near(dHi) && Math.abs(dHi) > 5e-4) opts.push(dHi)
      // Invasão tem prioridade; depois o menor ajuste.
      opts.sort((x, y) => {
        const ox = (x === -dLo ? dLo : dHi) < 0 ? 0 : 1
        const oy = (y === -dLo ? dLo : dHi) < 0 ? 0 : 1
        return ox - oy || Math.abs(x) - Math.abs(y)
      })
      for (const shift of opts) {
        const na = a + shift
        const nb = b + shift
        if (na >= lo - 5e-4 && nb <= hi + 5e-4) {
          offset = center + shift
          break
        }
      }
    }
    offset = roundMeters(offset)
    if (Math.abs(offset - center) > 5e-4) {
      const before = next
      next = updateOpening(next, op.id, { offset })
      if (next !== before) changed.push(op.id)
    }
  }
  return { project: next, changed }
}

/** 7) Móveis quase retos ficam exatamente a 0°, 90°, 180° ou 270° (só a rotação muda). */
function straightenItems(p: Project, tol: number): { project: Project; changed: string[] } {
  let next = p
  const changed: string[] = []
  for (const it of p.items) {
    if (it.locked) continue
    const r = ((it.rotation % 360) + 360) % 360
    const target = (Math.round(r / 90) * 90) % 360
    const diff = Math.abs(r - Math.round(r / 90) * 90)
    if (diff < 1e-6 || diff > tol) continue
    const before = next
    next = updateItem(next, it.id, { rotation: target })
    if (next !== before) changed.push(it.id)
  }
  return { project: next, changed }
}

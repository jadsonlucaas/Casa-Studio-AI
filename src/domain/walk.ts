/**
 * Navegação interna (caminhar pela casa) — mecanismo ÚNICO de colisão para teclado, joystick,
 * toque, roda do mouse e qualquer outro deslocamento da câmera na perspectiva interna (web e app).
 *
 * - Colisão contínua: o deslocamento é subdividido em passos curtos (≤ 5 cm, um quarto do raio),
 *   então nenhum movimento rápido ou quadro lento "pula" uma parede.
 * - Considera a espessura real de cada parede e o raio do corpo de quem caminha.
 * - Portas e vãos dão passagem somente se a abertura for alta o bastante (≥ 1,80 m), começar no
 *   piso e for larga o bastante para o corpo (largura ≥ 2 × raio); os batentes são sólidos.
 * - Janelas nunca dão passagem.
 * - Ao encostar, desliza ao longo da superfície (inclusive em paredes diagonais).
 * - Posição inválida (ex.: parede movida para cima de quem estava ali): só aceita movimentos que
 *   reduzem a sobreposição, até sair; `resolvePosition` procura o ponto livre mais próximo.
 * - Móveis (opcional, `items: true`): usa as dimensões e posições cadastradas de cada móvel que
 *   ocupa a faixa de altura do corpo (tapetes e itens suspensos não bloqueiam).
 * Nada aqui altera medidas do projeto.
 */
import type { Item, Point, Project } from './schema'
import { blocksPassage } from './blindex'
import { itemWorldFootprint, openingSpans, projectOnWall, wallLength } from './geometry'

/** Raio do "corpo" de quem caminha pela casa (m). */
export const WALK_RADIUS = 0.2
/** Altura livre mínima de um vão para dar passagem (m). */
export const PASSAGE_HEIGHT = 1.8
/** Maior passo de verificação (m). */
export const MAX_SUBSTEP = 0.05

export interface WalkOptions {
  radius?: number
  /** Considerar móveis como obstáculos. */
  items?: boolean
}

interface Contact {
  depth: number
  /** Normal (unitária) do obstáculo para o ponto. */
  nx: number
  ny: number
}

const EPS = 1e-6

function itemBlocks(i: Item) {
  // Faixa de altura do corpo: de 0,30 m (tapetes e rodapés não bloqueiam) até 1,20 m (armários suspensos não bloqueiam).
  return i.visible && i.elevation < 1.2 && i.elevation + i.height >= 0.3
}

function polygonContact(poly: Point[], p: Point, radius: number): Contact | null {
  let inside = false
  let best = Infinity
  let cx = 0
  let cy = 0
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j]
    const b = poly[i]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
    const pr = projectOnWall({ start: a, end: b }, p)
    if (pr.dist < best) {
      best = pr.dist
      cx = pr.closest.x
      cy = pr.closest.y
    }
  }
  const depth = inside ? radius + best : radius - best
  if (depth <= EPS) return null
  let nx = p.x - cx
  let ny = p.y - cy
  const len = Math.hypot(nx, ny)
  if (len < EPS) return { depth, nx: 0, ny: 0 }
  nx /= len
  ny /= len
  if (inside) {
    nx = -nx
    ny = -ny
  }
  return { depth, nx, ny }
}

/** Sobreposição mais profunda do corpo com paredes (e móveis, se pedido) em `p`; null = livre. */
export function walkContact(project: Project, p: Point, opts: WalkOptions = {}): Contact | null {
  const radius = opts.radius ?? WALK_RADIUS
  let worst: Contact | null = null
  for (const w of project.walls) {
    if (!w.visible) continue
    const L = wallLength(w)
    if (L <= 0) continue
    const pr = projectOnWall(w, p)
    const reach = w.thickness / 2 + radius
    if (pr.dist >= reach) continue
    const passage = openingSpans(
      w,
      project.openings.filter((o) => o.visible && !blocksPassage(o)),
    ).some((s) => s.v0 <= 0.05 && s.v1 >= PASSAGE_HEIGHT && s.u1 - s.u0 >= 2 * radius + 0.02 && pr.t >= s.u0 + radius && pr.t <= s.u1 - radius)
    if (passage) continue
    const depth = reach - pr.dist
    let nx = p.x - pr.closest.x
    let ny = p.y - pr.closest.y
    const len = Math.hypot(nx, ny)
    if (len > EPS) {
      nx /= len
      ny /= len
    } else {
      // Exatamente sobre o eixo: usa a normal da parede.
      const dx = (w.end.x - w.start.x) / L
      const dy = (w.end.y - w.start.y) / L
      nx = -dy
      ny = dx
    }
    if (!worst || depth > worst.depth) worst = { depth, nx, ny }
  }
  if (opts.items) {
    for (const it of project.items) {
      if (!itemBlocks(it)) continue
      const c = polygonContact(itemWorldFootprint(it), p, radius)
      if (c && (!worst || c.depth > worst.depth)) worst = c
    }
  }
  return worst
}

/** Diz se um ponto da planta está encostado em alguma parede (portas e vãos livres dão passagem). */
export function walkBlocked(project: Project, p: Point, radius = WALK_RADIUS, opts: Omit<WalkOptions, 'radius'> = {}): boolean {
  return walkContact(project, p, { ...opts, radius }) !== null
}

function depthAt(project: Project, p: Point, opts: WalkOptions) {
  return walkContact(project, p, opts)?.depth ?? 0
}

/** Um sub-passo curto com deslizamento. */
function subStep(project: Project, from: Point, to: Point, opts: WalkOptions): Point {
  const d0 = depthAt(project, from, opts)
  if (d0 > EPS) {
    // Posição inválida: aceita apenas movimentos que reduzem a sobreposição (sair, nunca atravessar).
    return depthAt(project, to, opts) < d0 - EPS ? to : from
  }
  const hit = walkContact(project, to, opts)
  if (!hit) return to
  const sx = to.x - from.x
  const sy = to.y - from.y
  // Desliza: remove a componente do passo que entra no obstáculo.
  const into = sx * hit.nx + sy * hit.ny
  if (into < 0) {
    const tangent = { x: from.x + sx - into * hit.nx, y: from.y + sy - into * hit.ny }
    if (!walkContact(project, tangent, opts)) return tangent
  }
  const slideX = { x: to.x, y: from.y }
  if (!walkContact(project, slideX, opts)) return slideX
  const slideY = { x: from.x, y: to.y }
  if (!walkContact(project, slideY, opts)) return slideY
  return from
}

/**
 * Passo de caminhada com colisão contínua: tenta ir de `from` até `to` (qualquer distância),
 * subdividindo o trajeto e deslizando ao longo de paredes. Não altera nenhuma medida do projeto.
 * (Assinatura compatível com a versão anterior: o 4º argumento pode ser o raio.)
 */
export function walkStep(project: Project, from: Point, to: Point, radiusOrOpts: number | WalkOptions = WALK_RADIUS): Point {
  const opts: WalkOptions = typeof radiusOrOpts === 'number' ? { radius: radiusOrOpts } : radiusOrOpts
  const dx = to.x - from.x
  const dy = to.y - from.y
  const dist = Math.hypot(dx, dy)
  if (!(dist > 0) || !Number.isFinite(dist)) return from
  const n = Math.ceil(dist / MAX_SUBSTEP)
  const sx = dx / n
  const sy = dy / n
  let pos = from
  for (let i = 0; i < n; i++) {
    const next = subStep(project, pos, { x: pos.x + sx, y: pos.y + sy }, opts)
    if (next === pos) break
    pos = next
  }
  return pos
}

/** Ponto livre mais próximo de `p` (busca em espiral até `maxDist`); devolve `p` se já estiver livre. */
export function resolvePosition(project: Project, p: Point, opts: WalkOptions = {}, maxDist = 2): Point {
  if (!walkContact(project, p, opts)) return p
  for (let r = 0.05; r <= maxDist + EPS; r += 0.05) {
    const steps = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.05))
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2
      const q = { x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r }
      if (!walkContact(project, q, opts)) return q
    }
  }
  return p
}

/**
 * Comando de caminhada comum a teclado, joystick e toque: `forward`/`strafe` em −1…1 relativos à
 * direção do olhar `dir` (no plano), percorrendo `distance` metros com colisão contínua.
 */
export function walkCommand(project: Project, pos: Point, dir: Point, forward: number, strafe: number, distance: number, opts: WalkOptions = {}): Point {
  const len = Math.hypot(dir.x, dir.y)
  if (!(len > EPS) || !(distance > 0)) return pos
  const fx = dir.x / len
  const fy = dir.y / len
  // "Direita" no plano (Y para baixo na planta = Z no 3D).
  const rx = -fy
  const ry = fx
  let mx = fx * forward + rx * strafe
  let my = fy * forward + ry * strafe
  const m = Math.hypot(mx, my)
  if (!(m > EPS)) return pos
  // Diagonal não anda mais rápido que reto.
  const k = Math.min(1, m) / m
  mx *= k * distance
  my *= k * distance
  return walkStep(project, pos, { x: pos.x + mx, y: pos.y + my }, opts)
}

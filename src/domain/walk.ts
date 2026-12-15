import type { Point, Project } from './schema'
import { openingSpans, projectOnWall, wallLength } from './geometry'

/** Raio do "corpo" de quem caminha pela casa (m). */
export const WALK_RADIUS = 0.2
/** Altura livre mínima de um vão para dar passagem (m). */
const PASSAGE_HEIGHT = 1.8

/** Diz se um ponto da planta está encostado em alguma parede (portas e vãos livres dão passagem). */
export function walkBlocked(project: Project, p: Point, radius = WALK_RADIUS): boolean {
  for (const w of project.walls) {
    if (!w.visible) continue
    const L = wallLength(w)
    if (L <= 0) continue
    const pr = projectOnWall(w, p)
    if (pr.dist >= w.thickness / 2 + radius) continue
    const passage = openingSpans(
      w,
      project.openings.filter((o) => o.visible && o.kind !== 'window'),
    ).some((s) => s.v0 <= 0.05 && s.v1 >= PASSAGE_HEIGHT && pr.t >= s.u0 && pr.t <= s.u1)
    if (!passage) return true
  }
  return false
}

/**
 * Passo de caminhada com colisão: tenta ir de `from` até `to`; se bater numa parede,
 * desliza ao longo dela (só X ou só Y). Não altera nenhuma medida do projeto.
 */
export function walkStep(project: Project, from: Point, to: Point, radius = WALK_RADIUS): Point {
  // Se já começou dentro de uma parede, deixa sair livremente.
  if (walkBlocked(project, from, radius)) return to
  if (!walkBlocked(project, to, radius)) return to
  const slideX = { x: to.x, y: from.y }
  if (!walkBlocked(project, slideX, radius)) return slideX
  const slideY = { x: from.x, y: to.y }
  if (!walkBlocked(project, slideY, radius)) return slideY
  return from
}

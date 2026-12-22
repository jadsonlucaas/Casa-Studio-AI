/**
 * Formato de troca de projetos (*.casa.json), sem dependência de armazenamento.
 * Compartilhado pela aplicação web (IndexedDB) e pela aplicação mobile (SQLite),
 * garantindo que um arquivo exportado em uma plataforma seja aberto na outra.
 */
import { EXPORT_FORMAT, ExportFileSchema, SCHEMA_VERSION, type ExportFile, type Project } from './schema'
import { migrateAndValidate, ProjectValidationError } from './migrations'
import { nowIso, uid } from './factory'

export type ExportedImage = ExportFile['images'][number]

/** Nome em minúsculas, sem acentos nem espaços, para usar em arquivos. */
export function fileSlug(name: string, fallback = 'projeto') {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  return slug || fallback
}

/** Nome de arquivo seguro a partir do nome do projeto. */
export function exportFileName(p: Project) {
  return `${fileSlug(p.name)}.casa.json`
}

/** Monta o envelope de exportação a partir do projeto e das imagens já codificadas. */
export function buildExportEnvelope(p: Project, images: ExportedImage[], app: string): ExportFile {
  return { format: EXPORT_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), app, project: p, images }
}

/** Limites de segurança para arquivos importados (valores generosos para uso real). */
export const IMPORT_LIMITS = {
  /** Tamanho máximo do arquivo de importação (texto JSON com fotografias em base64). */
  maxFileBytes: 200 * 1024 * 1024,
  /** Tamanho máximo de cada fotografia (igual ao limite de importação de fotos e do bucket). */
  maxImageBytes: 25 * 1024 * 1024,
  maxImages: 500,
  maxEntities: 20_000,
  maxPolygonPoints: 5_000,
  /** Maior medida aceita (m) e maior coordenada absoluta (m). */
  maxDimension: 1_000,
  maxCoordinate: 100_000,
  maxText: 20_000,
} as const

/** Tipos de imagem aceitos em fotografias importadas (SVG e outros formatos ativos são recusados). */
const IMAGE_DATA_URL = /^data:image\/(png|jpeg|jpg|webp|gif|heic|heif|avif|bmp);base64,[A-Za-z0-9+/]*={0,2}$/

/**
 * Verificações de sanidade além do esquema: números absurdos, quantidades excessivas e textos enormes
 * (protege contra arquivos malformados ou maliciosos). Não altera nenhum dado.
 */
export function assertSaneProject(p: Project) {
  const L = IMPORT_LIMITS
  const errors: string[] = []
  const entities = p.walls.length + p.openings.length + p.rooms.length + p.items.length + p.measurements.length + p.referenceImages.length
  if (entities > L.maxEntities) errors.push(`Quantidade de elementos acima do limite (${entities}).`)
  if (p.referenceImages.length > L.maxImages) errors.push(`Quantidade de fotografias acima do limite (${p.referenceImages.length}).`)
  const coord = (pt: { x: number; y: number }, what: string) => {
    if (Math.abs(pt.x) > L.maxCoordinate || Math.abs(pt.y) > L.maxCoordinate) errors.push(`Coordenada fora do limite em ${what}.`)
  }
  const dim = (v: number, what: string) => {
    if (!(v >= 0 && v <= L.maxDimension)) errors.push(`Medida fora do limite em ${what}: ${v}.`)
  }
  for (const w of p.walls) {
    coord(w.start, w.name)
    coord(w.end, w.name)
    dim(w.thickness, w.name)
    dim(w.height, w.name)
  }
  for (const o of p.openings) {
    dim(o.width, o.name)
    dim(o.height, o.name)
    dim(Math.abs(o.offset), o.name)
  }
  for (const r of p.rooms) {
    if (r.polygon.length > L.maxPolygonPoints) errors.push(`Ambiente "${r.name}" com pontos demais.`)
    r.polygon.forEach((pt) => coord(pt, r.name))
  }
  for (const i of p.items) {
    coord(i.position, i.name)
    dim(i.width, i.name)
    dim(i.depth, i.name)
    dim(i.height, i.name)
    if (!Number.isFinite(i.rotation)) errors.push(`Rotação inválida em ${i.name}.`)
  }
  for (const m of p.measurements) {
    coord(m.a, m.name)
    coord(m.b, m.name)
  }
  const texts = [p.name, p.description, ...p.walls.map((w) => w.name), ...p.items.map((i) => i.name), ...p.rooms.map((r) => r.notes)]
  if (texts.some((t) => t.length > L.maxText)) errors.push('Texto excessivamente longo no projeto.')
  if (errors.length) throw new ProjectValidationError('O arquivo contém dados fora dos limites aceitos.', errors.slice(0, 10))
}

/** Valida o texto de um arquivo exportado e devolve projeto + imagens (sem gravar). */
export function parseExport(text: string): { project: Project; images: ExportedImage[] } {
  if (text.length > IMPORT_LIMITS.maxFileBytes) throw new ProjectValidationError('O arquivo é grande demais para importar (limite de 200 MB).')
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new ProjectValidationError('O arquivo não é um JSON válido.')
  }
  const file = ExportFileSchema.safeParse(json)
  if (!file.success) {
    throw new ProjectValidationError('O arquivo não é uma exportação do Casa Studio AI.', file.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`))
  }
  const project = migrateAndValidate(file.data.project)
  assertSaneProject(project)
  const known = new Set(project.referenceImages.map((i) => i.id))
  const seen = new Set<string>()
  const images: ExportedImage[] = []
  for (const img of file.data.images) {
    if (!known.has(img.id) || seen.has(img.id)) continue
    if (!IMAGE_DATA_URL.test(img.dataUrl)) throw new ProjectValidationError(`Fotografia "${img.id}" em formato não aceito (somente imagens PNG, JPEG, WebP, GIF, HEIC, AVIF ou BMP).`)
    const b64 = img.dataUrl.length - img.dataUrl.indexOf(',') - 1
    if ((b64 * 3) / 4 > IMPORT_LIMITS.maxImageBytes) throw new ProjectValidationError(`Fotografia "${img.id}" excede 25 MB.`)
    seen.add(img.id)
    images.push(img)
  }
  return { project, images }
}

/**
 * Prepara um projeto importado como NOVO projeto (novo ID), preservando o conteúdo.
 * As fotografias recebem novos IDs para não colidir com projetos existentes.
 * Devolve o projeto e o mapeamento (id antigo → id novo) das imagens.
 */
export function reidentifyImported(project: Project): { project: Project; imageIdMap: Map<string, string> } {
  const imageIdMap = new Map<string, string>()
  for (const img of project.referenceImages) imageIdMap.set(img.id, uid('img'))
  return {
    project: {
      ...project,
      id: uid('proj'),
      updatedAt: nowIso(),
      referenceImages: project.referenceImages.map((i) => ({ ...i, id: imageIdMap.get(i.id)! })),
    },
    imageIdMap,
  }
}

/** Separa o cabeçalho de um data URL (mime) do conteúdo em base64. */
export function splitDataUrl(dataUrl: string): { mime: string; base64: string } {
  const comma = dataUrl.indexOf(',')
  const head = dataUrl.slice(0, comma)
  return { mime: /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream', base64: dataUrl.slice(comma + 1) }
}

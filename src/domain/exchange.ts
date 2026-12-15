/**
 * Formato de troca de projetos (*.casa.json), sem dependência de armazenamento.
 * Compartilhado pela aplicação web (IndexedDB) e pela aplicação mobile (SQLite),
 * garantindo que um arquivo exportado em uma plataforma seja aberto na outra.
 */
import { EXPORT_FORMAT, ExportFileSchema, SCHEMA_VERSION, type ExportFile, type Project } from './schema'
import { migrateAndValidate, ProjectValidationError } from './migrations'
import { nowIso, uid } from './factory'

export type ExportedImage = ExportFile['images'][number]

/** Nome de arquivo seguro a partir do nome do projeto. */
export function exportFileName(p: Project) {
  const slug = p.name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  return `${slug || 'projeto'}.casa.json`
}

/** Monta o envelope de exportação a partir do projeto e das imagens já codificadas. */
export function buildExportEnvelope(p: Project, images: ExportedImage[], app: string): ExportFile {
  return { format: EXPORT_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), app, project: p, images }
}

/** Valida o texto de um arquivo exportado e devolve projeto + imagens (sem gravar). */
export function parseExport(text: string): { project: Project; images: ExportedImage[] } {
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
  const known = new Set(project.referenceImages.map((i) => i.id))
  const images = file.data.images.filter((i) => known.has(i.id))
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

import { EXPORT_FORMAT, ExportFileSchema, SCHEMA_VERSION, type ExportFile, type Project } from '../domain/schema'
import { migrateAndValidate, ProjectValidationError } from '../domain/migrations'
import { nowIso, uid } from '../domain/factory'
import { getImage, putImage, saveProject } from './db'

export const APP_ID = 'Casa Studio AI 0.1.0 (Fase 1)'

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(bin)}`
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, body] = dataUrl.split(',')
  const mime = /data:([^;]+)/.exec(head)?.[1] ?? 'application/octet-stream'
  const bin = atob(body)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

/** Monta o arquivo de exportação (projeto + fotografias embutidas em base64). */
export async function buildExport(p: Project, includeImages = true): Promise<ExportFile> {
  const images: ExportFile['images'] = []
  if (includeImages) {
    for (const img of p.referenceImages) {
      const blob = await getImage(img.id)
      if (blob) images.push({ id: img.id, dataUrl: await blobToDataUrl(blob) })
    }
  }
  return { format: EXPORT_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: nowIso(), app: APP_ID, project: p, images }
}

export function exportFileName(p: Project) {
  const slug = p.name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
  return `${slug || 'projeto'}.casa.json`
}

/** Valida o texto de um arquivo exportado e devolve projeto + imagens (sem gravar). */
export function parseExport(text: string): { project: Project; images: ExportFile['images'] } {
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
 * Importa um projeto como NOVO projeto (novo ID), preservando todo o conteúdo.
 * Fotografias recebem novos IDs para não colidir com projetos existentes.
 */
export async function importProjectFromText(text: string): Promise<Project> {
  const { project, images } = parseExport(text)
  const idMap = new Map<string, string>()
  for (const img of project.referenceImages) idMap.set(img.id, uid('img'))
  const imported: Project = {
    ...project,
    id: uid('proj'),
    updatedAt: nowIso(),
    referenceImages: project.referenceImages.map((i) => ({ ...i, id: idMap.get(i.id)! })),
  }
  for (const img of images) {
    const newId = idMap.get(img.id)
    if (newId) await putImage(newId, imported.id, dataUrlToBlob(img.dataUrl))
  }
  await saveProject(imported)
  return imported
}

import type { ExportFile, Project } from '../domain/schema'
import { buildExportEnvelope, parseExport, reidentifyImported } from '../domain/exchange'
import { getImage, putImage, saveProject } from './db'

// Reexportados para manter a API pública deste módulo.
export { exportFileName, parseExport } from '../domain/exchange'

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
  return buildExportEnvelope(p, images, APP_ID)
}

/**
 * Importa um projeto como NOVO projeto (novo ID), preservando todo o conteúdo.
 * Fotografias recebem novos IDs para não colidir com projetos existentes.
 */
export async function importProjectFromText(text: string): Promise<Project> {
  const parsed = parseExport(text)
  const { project: imported, imageIdMap: idMap } = reidentifyImported(parsed.project)
  const images = parsed.images
  for (const img of images) {
    const newId = idMap.get(img.id)
    if (newId) await putImage(newId, imported.id, dataUrlToBlob(img.dataUrl))
  }
  await saveProject(imported)
  return imported
}

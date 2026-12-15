import {
  buildExportEnvelope,
  exportFileName,
  parseExport,
  reidentifyImported,
  splitDataUrl,
  type ExportedImage,
} from '@shared/domain/exchange'
import type { ExportFile, Project } from '@shared/domain/schema'
import { getImageStore, getRepository } from '@/services/persistence'
import { APP_ID } from '@/config/app'

/**
 * Exportação/importação no MESMO formato da aplicação web (*.casa.json),
 * com as fotografias embutidas em base64. É o meio de levar um projeto
 * do computador para o celular e vice-versa, já que tudo é local.
 */
export async function buildExportFile(p: Project): Promise<ExportFile> {
  const images: ExportedImage[] = []
  for (const img of p.referenceImages) {
    const data = await getImageStore().readBase64(img.id)
    if (data) images.push({ id: img.id, dataUrl: `data:${img.mime || data.mime};base64,${data.base64}` })
  }
  return buildExportEnvelope(p, images, APP_ID)
}

export { exportFileName }

/** Valida e grava um projeto importado como NOVO projeto. Lança ProjectValidationError se inválido. */
export async function importProjectText(text: string): Promise<Project> {
  const parsed = parseExport(text)
  const { project, imageIdMap } = reidentifyImported(parsed.project)
  for (const img of parsed.images) {
    const newId = imageIdMap.get(img.id)
    if (!newId) continue
    const { mime, base64 } = splitDataUrl(img.dataUrl)
    await getImageStore().writeBase64(newId, project.id, base64, mime)
  }
  await getRepository().save(project)
  return project
}

import * as DocumentPicker from 'expo-document-picker'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { ProjectValidationError } from '@shared/domain/migrations'
import { buildExportFile, exportFileName, importProjectText } from '@/services/io/exchange'
import { IMPORT_LIMITS } from '@shared/domain/exchange'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { openProjectObject } from './projectService'

/** Exporta o projeto aberto (*.casa.json) e abre a folha de compartilhamento do sistema. */
export async function exportCurrentProject(): Promise<boolean> {
  const ui = useUIStore.getState()
  const p = useProjectStore.getState().project
  if (!p) return false
  try {
    await useProjectStore.getState().saveNow()
    const file = await buildExportFile(p)
    const out = new File(Paths.cache, exportFileName(p))
    if (out.exists) out.delete()
    out.create()
    await out.write(JSON.stringify(file, null, 2))
    if (!(await Sharing.isAvailableAsync())) {
      ui.toast('O compartilhamento não está disponível neste aparelho.', 'erro')
      return false
    }
    await Sharing.shareAsync(out.uri, { mimeType: 'application/json', UTI: 'public.json', dialogTitle: `Exportar ${p.name}` })
    ui.toast(`Projeto exportado (${file.images.length} fotografia(s) incluída(s)).`, 'sucesso')
    return true
  } catch (e) {
    ui.toast(`Falha ao exportar: ${e instanceof Error ? e.message : String(e)}`, 'erro')
    return false
  }
}

/** Seleciona um arquivo *.casa.json (exportado pela web ou pelo app) e importa como novo projeto. */
export async function importProjectFromPicker(): Promise<boolean> {
  const ui = useUIStore.getState()
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/json', 'text/plain', '*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  })
  if (res.canceled || !res.assets?.length) return false
  try {
    const file = new File(res.assets[0].uri)
    if ((file.size ?? 0) > IMPORT_LIMITS.maxFileBytes) throw new Error('O arquivo é grande demais para importar (limite de 200 MB).')
    const text = await file.text()
    const p = await importProjectText(text)
    await openProjectObject(p)
    ui.toast(`Projeto "${p.name}" importado com sucesso.`, 'sucesso')
    return true
  } catch (e) {
    const msg =
      e instanceof ProjectValidationError
        ? [e.message, ...e.details].join(' ')
        : `Falha ao importar: ${e instanceof Error ? e.message : String(e)}`
    ui.toast(msg, 'erro')
    return false
  }
}

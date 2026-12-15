import * as ImagePicker from 'expo-image-picker'
import { nowIso, uid } from '@shared/domain/factory'
import { addReferenceImage, removeReferenceImage, updateReferenceImage } from '@shared/domain/operations'
import type { ReferenceImage } from '@shared/domain/schema'
import { getImageStore } from '@/services/persistence'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'

export type PhotoSource = 'camera' | 'library'

/**
 * Adiciona fotografias de referência pela câmera ou pela galeria.
 * A permissão é pedida apenas no momento do uso, com a justificativa configurada em app.config.ts.
 */
export async function addPhotos(source: PhotoSource, roomId: string | null = null): Promise<number> {
  const ui = useUIStore.getState()
  const project = useProjectStore.getState().project
  if (!project) return 0
  const perm =
    source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync()
  if (!perm.granted) {
    ui.toast(
      source === 'camera'
        ? 'Sem permissão para a câmera. Libere o acesso nos Ajustes do aparelho para fotografar os ambientes.'
        : 'Sem permissão para as fotos. Libere o acesso nos Ajustes do aparelho para anexar referências.',
      'erro',
    )
    return 0
  }
  const opts: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 0.8,
    allowsMultipleSelection: source === 'library',
    selectionLimit: 10,
    exif: false,
  }
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts)
  if (res.canceled) return 0
  let added = 0
  for (const asset of res.assets) {
    try {
      const id = uid('img')
      const mime = asset.mimeType ?? 'image/jpeg'
      const { size } = await getImageStore().importFromUri(id, project.id, asset.uri, mime)
      const t = nowIso()
      const meta: ReferenceImage = {
        id,
        type: 'referenceImage',
        name: (asset.fileName ?? `Foto ${t.slice(0, 10)}`).replace(/\.[a-z0-9]+$/i, ''),
        roomId,
        mime,
        size: Math.max(0, Math.round(asset.fileSize ?? size ?? 0)),
        createdAt: t,
        updatedAt: t,
      }
      useProjectStore.getState().apply((p) => addReferenceImage(p, meta))
      added++
    } catch (e) {
      ui.toast(`Não foi possível salvar uma fotografia: ${e instanceof Error ? e.message : String(e)}`, 'erro')
    }
  }
  if (added) ui.toast(`${added} fotografia(s) adicionada(s).`, 'sucesso')
  return added
}

export function updatePhoto(id: string, patch: Partial<Pick<ReferenceImage, 'name' | 'roomId'>>) {
  useProjectStore.getState().apply((p) => updateReferenceImage(p, id, patch))
}

/** Remove metadados e arquivo. (O arquivo só é apagado após confirmação do usuário na interface.) */
export async function deletePhoto(id: string) {
  useProjectStore.getState().apply((p) => removeReferenceImage(p, id))
  await getImageStore().remove(id)
}

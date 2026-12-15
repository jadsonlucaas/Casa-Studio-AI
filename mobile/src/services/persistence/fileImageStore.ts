import { Directory, File, Paths } from 'expo-file-system'
import type { ImageStore } from './types'

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/gif': 'gif',
}

/**
 * Fotografias em arquivos dentro do diretório privado do aplicativo
 * (Documents/images/<projeto>/<id>.<ext>). Nada é enviado para fora do aparelho.
 */
export class FileImageStore implements ImageStore {
  private readonly root: Directory

  constructor(root?: Directory) {
    this.root = root ?? new Directory(Paths.document, 'images')
  }

  private projectDir(projectId: string) {
    const d = new Directory(this.root, projectId)
    if (!d.exists) d.create({ intermediates: true, idempotent: true })
    return d
  }

  /** Procura o arquivo da imagem em qualquer pasta de projeto. */
  private find(id: string): File | null {
    if (!this.root.exists) return null
    for (const entry of this.root.list()) {
      if (!(entry instanceof Directory)) continue
      for (const f of entry.list()) {
        if (f instanceof File && f.name.startsWith(id + '.')) return f
      }
    }
    return null
  }

  private target(id: string, projectId: string, mime: string) {
    return new File(this.projectDir(projectId), `${id}.${EXT[mime] ?? 'img'}`)
  }

  async importFromUri(id: string, projectId: string, sourceUri: string, mime: string) {
    const dest = this.target(id, projectId, mime)
    const src = new File(sourceUri)
    await src.copy(dest)
    return { size: dest.size ?? src.size ?? 0 }
  }

  async writeBase64(id: string, projectId: string, base64: string, mime: string) {
    const dest = this.target(id, projectId, mime)
    if (!dest.exists) dest.create({ intermediates: true })
    await dest.write(base64, { encoding: 'base64' })
  }

  async readBase64(id: string) {
    const f = this.find(id)
    if (!f) return null
    const ext = f.extension.replace('.', '').toLowerCase()
    const mime = Object.entries(EXT).find(([, e]) => e === ext)?.[0] ?? 'application/octet-stream'
    return { base64: await f.base64(), mime }
  }

  async uriOf(id: string) {
    return this.find(id)?.uri ?? null
  }

  async copy(fromId: string, toId: string, projectId: string) {
    const f = this.find(fromId)
    if (!f) return
    const dest = new File(this.projectDir(projectId), `${toId}${f.extension}`)
    await f.copy(dest)
  }

  async remove(id: string) {
    const f = this.find(id)
    if (f?.exists) f.delete()
  }

  async removeProject(projectId: string) {
    const d = new Directory(this.root, projectId)
    if (d.exists) d.delete()
  }
}

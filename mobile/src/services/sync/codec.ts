import type { ImageCodec } from '@shared/sync/supabaseRemote'
import type { NativeImage } from '@/services/persistence'

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

/** base64 → bytes (sem depender de Buffer, que não existe no React Native). */
export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '')
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4))
  let o = 0
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63)
    out[o++] = (n >> 16) & 255
    if (clean[i + 2] !== undefined && o < out.length) out[o++] = (n >> 8) & 255
    if (clean[i + 3] !== undefined && o < out.length) out[o++] = n & 255
  }
  return out.subarray(0, o)
}

export function bytesToBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0)
    s += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=')
  }
  return s
}

/** Converte fotografias do app (base64) para o Storage e de volta. */
export const nativeImageCodec: ImageCodec<NativeImage> = {
  toUpload(img) {
    const bytes = base64ToBytes(img.base64)
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  },
  async fromDownload(blob) {
    const buf = new Uint8Array(await blob.arrayBuffer())
    return { base64: bytesToBase64(buf), type: blob.type || 'image/jpeg', size: buf.length }
  },
}

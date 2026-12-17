/**
 * Envia UMA fotografia para a Edge Function "analisar-movel" (só quando o usuário pede).
 * Antes de enviar, a imagem é redesenhada num canvas: fica com no máximo 1568 px no lado maior
 * (o tamanho que a IA aproveita) e perde todos os metadados (ex.: localização GPS da câmera).
 */
import { getClient } from './remote'
import { photoOptions, type FurnitureGuess } from '../domain/photoFurniture'

export const MAX_SIDE = 1568

export class AnalyzeError extends Error {
  readonly code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

/** Reduz e re-codifica como JPEG (sem metadados). Retorna base64 sem o prefixo data:. */
export async function prepareImage(blob: Blob): Promise<{ data: string; mediaType: 'image/jpeg' }> {
  const bmp = await createImageBitmap(blob).catch(() => {
    throw new AnalyzeError('Não foi possível ler esta imagem neste navegador.')
  })
  const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  const w = Math.max(1, Math.round(bmp.width * s))
  const h = Math.max(1, Math.round(bmp.height * s))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AnalyzeError('Não foi possível preparar a imagem.')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const url = canvas.toDataURL('image/jpeg', 0.85)
  return { data: url.slice(url.indexOf(',') + 1), mediaType: 'image/jpeg' }
}

/** Chama a função na nuvem. Lança AnalyzeError com mensagem pronta para o usuário. */
export async function analyzeFurniturePhoto(blob: Blob, hint: string): Promise<unknown> {
  const img = await prepareImage(blob)
  const client = await getClient()
  const { data, error } = await client.functions.invoke<{ guess?: FurnitureGuess; error?: string }>('analisar-movel', {
    body: { image: img.data, mediaType: img.mediaType, hint: hint.trim().slice(0, 200), ...photoOptions() },
  })
  if (error) {
    // FunctionsHttpError traz a resposta da função; tentamos ler a mensagem amigável dela.
    const ctx = (error as { context?: Response }).context
    let msg = 'Não foi possível analisar a foto agora. Verifique a conexão e tente de novo.'
    let code: string | undefined
    if (ctx && typeof ctx.json === 'function') {
      const body = (await ctx.json().catch(() => null)) as { error?: string; code?: string } | null
      if (body?.error) msg = body.error
      code = body?.code
      if (ctx.status === 404) msg = 'A análise por IA ainda não está disponível na nuvem deste projeto.'
    }
    throw new AnalyzeError(msg, code)
  }
  if (!data?.guess) throw new AnalyzeError(data?.error ?? 'A IA não devolveu uma estimativa.')
  return data.guess
}

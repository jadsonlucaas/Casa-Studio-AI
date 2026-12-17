/**
 * Edge Function "analisar-movel" — recebe UMA fotografia de um móvel e devolve uma estimativa
 * (tipo do catálogo, medidas, cor, material) para o app montar um móvel paramétrico.
 *
 * Segurança e privacidade:
 * - Só aceita usuários logados (o gateway do Supabase valida o JWT; aqui conferimos de novo).
 * - A chave da Anthropic fica no segredo ANTHROPIC_API_KEY do projeto Supabase, nunca no app.
 * - A foto chega já reduzida e sem metadados (o app redesenha a imagem antes de enviar)
 *   e não é gravada em lugar nenhum por esta função.
 * - O resultado é sempre uma ESTIMATIVA: o app marca medidas e posição como "estimado".
 *
 * Modelo: CASA_VISION_MODEL (padrão claude-opus-5-5). Para reduzir custo, pode ser trocado
 * por claude-haiku-5-5 sem mudar o app.
 */
import Anthropic from 'npm:@anthropic-ai/sdk@1.22.0'
import { createClient } from 'npm:@supabase/supabase-js@2'

const MAX_IMAGE_BYTES = 4_500_000 // base64 decodificado; o limite da API é 5 MB por imagem
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
type MediaType = (typeof MEDIA_TYPES)[number]

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface Option {
  id: string
  name: string
}

interface RequestBody {
  image: string
  mediaType: MediaType
  hint: string
  catalog: Option[]
  materials: Option[]
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

const ID_RE = /^[a-z0-9_]{1,40}$/

function parseOptions(v: unknown, max: number): Option[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > max) return null
  const out: Option[] = []
  for (const o of v) {
    if (!o || typeof o !== 'object') return null
    const { id, name } = o as Record<string, unknown>
    if (typeof id !== 'string' || !ID_RE.test(id) || typeof name !== 'string' || name.length > 80) return null
    out.push({ id, name })
  }
  return out
}

function parseBody(raw: unknown): RequestBody | string {
  if (!raw || typeof raw !== 'object') return 'Corpo inválido.'
  const b = raw as Record<string, unknown>
  if (typeof b.image !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(b.image)) return 'Imagem ausente ou inválida.'
  if (b.image.length * 0.75 > MAX_IMAGE_BYTES) return 'Imagem grande demais.'
  if (!MEDIA_TYPES.includes(b.mediaType as MediaType)) return 'Formato de imagem não suportado.'
  const hint = typeof b.hint === 'string' ? b.hint.slice(0, 200) : ''
  const catalog = parseOptions(b.catalog, 120)
  const materials = parseOptions(b.materials, 40)
  if (!catalog || !materials) return 'Lista de opções inválida.'
  return { image: b.image, mediaType: b.mediaType as MediaType, hint, catalog, materials }
}

/** Esquema da resposta (structured outputs): o modelo só pode escolher ids que o app conhece. */
function outputSchema(catalog: Option[], materials: Option[]) {
  const hex = { type: 'string', description: 'Cor no formato #rrggbb' }
  return {
    type: 'object',
    additionalProperties: false,
    required: ['found', 'catalogId', 'name', 'width', 'depth', 'height', 'color', 'accentColor', 'materialId', 'finishLabel', 'sofaType', 'seats', 'chaiseSide', 'confidence', 'notes'],
    properties: {
      found: { type: 'boolean', description: 'false se a foto não mostra claramente um móvel' },
      catalogId: { type: 'string', enum: catalog.map((c) => c.id) },
      name: { type: 'string', description: 'Nome curto em português, ex.: "Sofá cinza com chaise"' },
      width: { type: 'number', description: 'Largura em metros (lado maior visto de frente)' },
      depth: { type: 'number', description: 'Profundidade em metros' },
      height: { type: 'number', description: 'Altura em metros' },
      color: hex,
      accentColor: { type: 'string', description: 'Cor secundária (#rrggbb) ou string vazia' },
      materialId: { type: 'string', enum: materials.map((m) => m.id) },
      finishLabel: { type: 'string', description: 'Acabamento descritivo, ex.: "tecido linho, pés de madeira"' },
      sofaType: { type: 'string', enum: ['nenhum', 'dois_lugares', 'tres_lugares', 'L', 'chaise', 'retratil'] },
      seats: { type: 'integer', description: 'Lugares (sofás); 0 se não se aplica' },
      chaiseSide: { type: 'string', enum: ['nenhum', 'esquerda', 'direita'] },
      confidence: { type: 'string', enum: ['alta', 'media', 'baixa'] },
      notes: { type: 'string', description: 'Em português: como as medidas foram estimadas e o que conferir' },
    },
  }
}

const SYSTEM = `Você ajuda um app de planta de casa a representar móveis a partir de fotografias.
Identifique o móvel principal da foto (ou o indicado pelo usuário) e escolha o tipo mais próximo na lista do catálogo.
Estime largura, profundidade e altura em METROS usando referências visuais (portas ~2,10 m, tomadas ~0,30 m do piso, assento ~0,45 m, bancada ~0,90 m, piso cerâmico comum 0,60 m).
Na dúvida, use medidas típicas do tipo de móvel e baixe a confiança. Nunca invente detalhes que não aparecem na foto.
Cores em #rrggbb, tiradas do próprio móvel. Escreva nome, acabamento e observações em português do Brasil.`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405)

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) return json({ error: 'A análise por IA ainda não foi configurada (falta a chave ANTHROPIC_API_KEY no Supabase).', code: 'not_configured' }, 503)

  // Confere o usuário logado (além da verificação de JWT do gateway).
  const auth = req.headers.get('Authorization') ?? ''
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) return json({ error: 'Entre na sua conta para usar a análise por IA.', code: 'unauthorized' }, 401)

  let raw: unknown
  try {
    raw = await req.json()
  } catch {
    return json({ error: 'Corpo inválido.' }, 400)
  }
  const body = parseBody(raw)
  if (typeof body === 'string') return json({ error: body }, 400)

  const catalogText = body.catalog.map((c) => `- ${c.id}: ${c.name}`).join('\n')
  const materialText = body.materials.map((m) => `- ${m.id}: ${m.name}`).join('\n')
  const ask = body.hint ? `O usuário indicou: "${body.hint}".` : 'Use o móvel mais destacado da foto.'

  const client = new Anthropic({ apiKey })
  try {
    const response = await client.beta.messages.create({
      model: Deno.env.get('CASA_VISION_MODEL') || 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: { type: 'json_schema', schema: outputSchema(body.catalog, body.materials) } },
      system: SYSTEM,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: body.mediaType, data: body.image } },
            { type: 'text', text: `${ask}\n\nCatálogo (catalogId):\n${catalogText}\n\nMateriais (materialId):\n${materialText}` },
          ],
        },
      ],
    })
    if (response.stop_reason === 'refusal') return json({ error: 'A IA não conseguiu analisar esta foto.', code: 'refusal' }, 422)
    const text = response.content.find((b) => b.type === 'text')
    if (!text || text.type !== 'text') return json({ error: 'Resposta vazia da IA.' }, 502)
    return json({ guess: JSON.parse(text.text), model: response.model })
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: 'Muitas análises seguidas. Tente de novo em instantes.', code: 'rate_limited' }, 429)
    if (err instanceof Anthropic.AuthenticationError) return json({ error: 'A chave da IA configurada no Supabase é inválida.', code: 'bad_key' }, 503)
    if (err instanceof Anthropic.APIError) return json({ error: `Falha na IA (${err.status ?? 'sem status'}).` }, 502)
    return json({ error: 'Falha inesperada ao analisar a foto.' }, 500)
  }
})

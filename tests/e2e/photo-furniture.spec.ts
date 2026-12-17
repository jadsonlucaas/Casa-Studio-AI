/**
 * Criar móvel a partir de fotografia, com a nuvem e a função de IA SIMULADAS
 * (o container de testes não acessa *.supabase.co nem a API da Anthropic).
 */
import { expect, test } from '@playwright/test'
import { PNG, openApp, project } from './helpers'
import { BASE, Cloud, USER_A } from './cloud'

const GUESS = {
  found: true,
  catalogId: 'sofa_chaise',
  name: 'Sofá cinza com chaise',
  width: 2.35,
  depth: 0.92,
  height: 0.88,
  color: '#7a7a7a',
  accentColor: '',
  materialId: 'movel_tecido',
  finishLabel: 'tecido linho',
  sofaType: 'chaise',
  seats: 3,
  chaiseSide: 'esquerda',
  confidence: 'media',
  notes: 'Largura estimada pela porta ao lado.',
}

test('cria um móvel estimado a partir da foto, só depois da revisão', async ({ page, context }) => {
  const cloud = new Cloud()
  await cloud.attach(context)
  const sent: { body: Record<string, unknown>; auth: string }[] = []
  await context.route(`${BASE}/functions/v1/analisar-movel`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    sent.push({ body: route.request().postDataJSON(), auth: route.request().headers()['authorization'] ?? '' })
    await route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ guess: GUESS, model: 'simulado' }) })
  })

  await openApp(page)
  const before = await project(page)
  const sala = before.rooms.find((r) => r.name === 'Sala')!

  await page.getByTestId('tab-fotos').click()
  await page.getByTestId('photo-input').setInputFiles([{ name: 'sofa.png', mimeType: 'image/png', buffer: PNG }])
  await page.getByTestId('photo-room').selectOption(sala.id)
  await page.getByTestId('photo-furniture-open').click()
  await expect(page.getByTestId('photo-furniture')).toBeVisible()
  await expect(page.getByTestId('photo-furniture-privacy')).toBeVisible()

  // Sem login, a análise fica bloqueada e nada é enviado.
  await expect(page.getByTestId('photo-furniture-login')).toBeVisible()
  await expect(page.getByTestId('photo-furniture-analyze')).toBeDisabled()
  expect(sent).toHaveLength(0)

  // Entra na conta e volta ao diálogo.
  await page.getByTestId('photo-furniture').getByRole('button', { name: 'Fechar' }).click()
  await page.getByTestId('btn-sync').click()
  await page.getByTestId('sync-email-input').fill(USER_A.email)
  await page.getByTestId('sync-password-input').fill('segredo123')
  await page.getByTestId('sync-submit').click()
  await expect(page.getByTestId('sync-email')).toHaveText(USER_A.email)
  await page.keyboard.press('Escape')
  // Ao entrar, o app passa a usar o espaço da conta: importa a foto de novo ali.
  await page.getByTestId('tab-fotos').click()
  await page.getByTestId('photo-input').setInputFiles([{ name: 'sofa.png', mimeType: 'image/png', buffer: PNG }])
  const salaConta = (await project(page)).rooms.find((r) => r.name === 'Sala')!
  await page.getByTestId('photo-room').selectOption(salaConta.id)
  const beforeAi = await project(page)

  await page.getByTestId('photo-furniture-open').click()
  await page.getByTestId('photo-furniture-hint').fill('o sofá cinza')
  await page.getByTestId('photo-furniture-analyze').click()
  await expect(page.getByTestId('photo-furniture-review')).toBeVisible()

  // O que foi enviado: JPEG reduzido (sem metadados), a dica e só ids do catálogo de móveis, com o token do usuário.
  expect(sent).toHaveLength(1)
  expect(sent[0].body.mediaType).toBe('image/jpeg')
  expect(sent[0].body.hint).toBe('o sofá cinza')
  expect((sent[0].body.catalog as { id: string }[]).some((c) => c.id === 'pilar')).toBe(false)
  expect(sent[0].auth).toMatch(/^Bearer .+\..+\..+/)

  // Ainda não entrou no projeto.
  expect((await project(page)).items).toHaveLength(beforeAi.items.length)
  await expect(page.getByTestId('photo-furniture-confidence')).toContainText('Média')

  // Usuário corrige a altura antes de inserir.
  await page.getByTestId('photo-furniture-height').fill('0,90')
  await page.getByTestId('photo-furniture-height').press('Enter')
  await page.getByTestId('photo-furniture-add').click()
  await expect(page.getByTestId('photo-furniture')).toBeHidden()

  const after = await project(page)
  expect(after.items).toHaveLength(beforeAi.items.length + 1)
  const it = after.items.find((i) => i.name === 'Sofá cinza com chaise')! as unknown as {
    catalogId: string; width: number; depth: number; height: number; status: string; source: string
    verification: { dimensions: string; position: string }; sofa: { chaiseSide: string }; finish: { color: string }
  }
  expect(it).toMatchObject({ catalogId: 'sofa_chaise', width: 2.35, depth: 0.92, height: 0.9, status: 'planejado', source: 'fotografia' })
  expect(it.verification).toMatchObject({ dimensions: 'estimado', position: 'estimado' })
  expect(it.sofa.chaiseSide).toBe('esquerda')
  expect(it.finish.color).toBe('#7a7a7a')
  // Medidas da casa não mudam.
  expect(after.rooms).toEqual(beforeAi.rooms)
  expect(after.walls).toEqual(beforeAi.walls)
  await page.screenshot({ path: 'test-results/movel-da-foto.png' })
})

test('mostra a mensagem da nuvem quando a análise não está configurada', async ({ page, context }) => {
  const cloud = new Cloud()
  await cloud.attach(context)
  await context.route(`${BASE}/functions/v1/analisar-movel`, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
      : route.fulfill({ status: 503, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: 'A análise por IA ainda não foi configurada (falta a chave ANTHROPIC_API_KEY no Supabase).', code: 'not_configured' }) }),
  )
  await openApp(page)
  await page.getByTestId('btn-sync').click()
  await page.getByTestId('sync-email-input').fill(USER_A.email)
  await page.getByTestId('sync-password-input').fill('segredo123')
  await page.getByTestId('sync-submit').click()
  await expect(page.getByTestId('sync-email')).toHaveText(USER_A.email)
  await page.keyboard.press('Escape')
  const n = (await project(page)).items.length

  await page.getByTestId('tab-fotos').click()
  await page.getByTestId('photo-input').setInputFiles([{ name: 'sofa.png', mimeType: 'image/png', buffer: PNG }])
  await page.getByTestId('photo-furniture-open').click()
  await page.getByTestId('photo-furniture-analyze').click()
  await expect(page.getByTestId('photo-furniture-error')).toContainText('ainda não foi configurada')
  expect((await project(page)).items).toHaveLength(n)
})

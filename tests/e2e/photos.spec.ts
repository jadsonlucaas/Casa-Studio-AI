import { expect, test, type Page } from '@playwright/test'
import { openApp, project } from './helpers'

async function photosReady(page: Page) {
  await expect(page.getByTestId('photo-status')).toContainText(/^\d+ fotos/, { timeout: 60_000 })
  return page.getByTestId('photo-thumb').count()
}

test('"Tirar fotos" fotografa a planta 2D e cada ambiente de vários ângulos, amplia e baixa', async ({ page }) => {
  const errors = await openApp(page)
  const before = await project(page)
  const cam = await page.evaluate(() => window.__CASA_3D__!.camera())
  await page.getByTestId('btn-take-photos').click()
  const total = await photosReady(page)
  expect(total).toBeGreaterThanOrEqual(before.rooms.length * 4 + 1)

  // As fotos têm o tamanho certo e são diferentes entre si (nenhuma vazia ou repetida).
  const info = await page.getByTestId('photo-thumb').locator('img').evaluateAll((imgs) =>
    Promise.all(
      (imgs as HTMLImageElement[]).map(async (i) => {
        await i.decode()
        const c = document.createElement('canvas')
        c.width = c.height = 32
        const x = c.getContext('2d')!
        x.drawImage(i, 0, 0, 32, 32)
        const d = x.getImageData(0, 0, 32, 32).data
        const lum = Array.from({ length: 1024 }, (_, k) => d[k * 4] + d[k * 4 + 1] + d[k * 4 + 2])
        return { w: i.naturalWidth, h: i.naturalHeight, range: Math.max(...lum) - Math.min(...lum), key: lum.join() }
      }),
    ),
  )
  // A primeira é a planta 2D (casa comprida: imagem em pé); as outras, do 3D.
  expect(info[0].h).toBeGreaterThan(1900)
  expect(info[0].h).toBeGreaterThan(info[0].w)
  for (const [k, i] of info.entries()) {
    if (k > 0) expect([i.w, i.h]).toEqual([1600, 1200])
    expect(i.range).toBeGreaterThan(60)
  }
  expect(new Set(info.map((i) => i.key)).size).toBe(total)

  await page.getByTestId('photo-room-planta').click()
  await expect(page.getByTestId('photo-thumb')).toHaveCount(1)
  const plan = page.waitForEvent('download')
  await page.getByTestId('photos-save-all').click()
  expect((await plan).suggestedFilename()).toBe('planta-2d.png')

  // Filtro por ambiente, ampliar, próxima e baixar uma.
  await page.getByTestId(`photo-room-${before.rooms[0].id}`).click()
  const own = await page.getByTestId('photo-thumb').count()
  expect(own).toBeLessThan(total)
  await page.getByTestId('photo-thumb').first().click()
  await expect(page.getByTestId('photo-large')).toBeVisible()
  const first = await page.getByTestId('photo-large').getAttribute('src')
  await page.getByTestId('photo-next').click()
  await expect(page.getByTestId('photo-large')).not.toHaveAttribute('src', first!)
  const one = page.waitForEvent('download')
  await page.getByTestId('photo-save').click()
  expect((await one).suggestedFilename()).toMatch(/-02\.jpg$/)

  // Esc volta para a galeria; baixar todas gera um .zip.
  await page.keyboard.press('Escape')
  await page.getByTestId('photo-room-todas').click()
  const all = page.waitForEvent('download')
  await page.getByTestId('photos-save-all').click()
  expect((await all).suggestedFilename()).toMatch(/^fotos-.*\.zip$/)

  // Fechar não muda o projeto nem a câmera do visualizador.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('photo-studio')).toHaveCount(0)
  expect(await project(page)).toEqual(before)
  expect(await page.evaluate(() => window.__CASA_3D__!.camera())).toEqual(cam)
  expect(errors).toEqual([])
})

test.describe('Celular', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
  test('fotos pelo menu "Mais", a partir da planta, sem transbordar a tela', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTestId('app-ready')).toHaveAttribute('data-layout', 'mobile', { timeout: 30_000 })
    await page.getByTestId('nav-menu').click()
    await page.getByTestId('btn-take-photos').click()
    expect(await photosReady(page)).toBeGreaterThan(4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await page.getByTestId('photo-thumb').first().click()
    await expect(page.getByTestId('photo-large')).toBeVisible()
  })

  test('no aparelho que compartilha arquivos (iPhone), salvar abre a folha de compartilhar com as fotos', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __shared: string[][] }
      w.__shared = []
      navigator.canShare = () => true
      navigator.share = async (d) => void w.__shared.push(d!.files!.map((f) => `${f.name}|${f.type}|${f.size > 5000}`))
    })
    await page.goto('/')
    await page.getByTestId('view-3d').click()
    await page.getByTestId('take-photos-3d').click()
    const total = await photosReady(page)
    await page.getByTestId('photos-save-all').click()
    await page.getByTestId('photo-thumb').first().click()
    await page.getByTestId('photo-save').click()
    const shared = await page.evaluate(() => (window as unknown as { __shared: string[][] }).__shared)
    expect(shared.map((s) => s.length)).toEqual([total, 1])
    expect(new Set(shared[0]).size).toBe(total)
    expect(shared[0][0]).toBe('planta-2d.png|image/png|true')
    for (const f of shared[0].slice(1)) expect(f).toMatch(/^[a-z0-9-]+-\d\d\.jpg\|image\/jpeg\|true$/)
  })
})

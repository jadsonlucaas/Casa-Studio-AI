/**
 * Layout de celular (tela de iPhone, toque): navegação inferior, folhas, toque, pinça e arraste.
 */
import { expect, test, type CDPSession, type Page } from '@playwright/test'
import { item, project, toScreen } from './helpers'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })

async function openMobile(page: Page, errors: string[] = []) {
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  await page.goto('/')
  await expect(page.getByTestId('app-ready')).toHaveAttribute('data-layout', 'mobile', { timeout: 30_000 })
  await expect(page.getByTestId('editor-2d')).toBeVisible()
  return errors
}

const touch = (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', pts: { x: number; y: number }[]) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q.x, y: q.y, id: i })) })

const view = (page: Page) => page.evaluate(() => window.__CASA_2D__!.getView())
const selection = (page: Page) => page.evaluate(() => (window.__CASA__!.selection() as { type: string }[]).map((s) => s.type))

test.describe('Celular', () => {
  test('mostra a planta em tela cheia, sem painéis laterais nem barra de status', async ({ page }) => {
    const errors = await openMobile(page)
    await expect(page.getByTestId('mobile-nav')).toBeVisible()
    await expect(page.getByTestId('statusbar')).toHaveCount(0)
    await expect(page.getByTestId('left-panel')).toHaveCount(0)
    await expect(page.getByTestId('right-panel')).toHaveCount(0)
    await expect(page.getByTestId('viewer-3d')).toHaveCount(0)
    // nada transborda horizontalmente
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
    await page.getByTestId('view-3d').click()
    await expect(page.getByTestId('viewer-3d')).toBeVisible()
    await expect(page.getByTestId('editor-2d')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('toque seleciona, arrasta o móvel selecionado; um dedo move a planta; pinça aproxima', async ({ page, context }) => {
    await openMobile(page)
    const cdp = await context.newCDPSession(page)
    const mesa = await item(page, 'Mesa de jantar')
    const s = await toScreen(page, mesa.position.x, mesa.position.y)
    await page.touchscreen.tap(s.x, s.y)
    await expect(page.getByTestId('mobile-selection')).toContainText('Mesa de jantar')
    expect(await selection(page)).toEqual(['item'])
    // arrasta o item selecionado
    await touch(cdp, 'touchStart', [s])
    for (let i = 1; i <= 8; i++) await touch(cdp, 'touchMove', [{ x: s.x - i * 4, y: s.y }])
    await touch(cdp, 'touchEnd', [])
    await expect.poll(async () => (await item(page, 'Mesa de jantar')).position.x).toBeLessThan(mesa.position.x)
    // tocar no vazio limpa a seleção
    await page.touchscreen.tap(12, 200)
    await expect(page.getByTestId('mobile-selection')).toHaveCount(0)
    // um dedo sobre um ambiente move a planta (não seleciona)
    const v0 = await view(page)
    await touch(cdp, 'touchStart', [{ x: 200, y: 500 }])
    for (let i = 1; i <= 10; i++) await touch(cdp, 'touchMove', [{ x: 200, y: 500 - i * 10 }])
    await touch(cdp, 'touchEnd', [])
    expect((await view(page)).y).toBeCloseTo(v0.y - 100, 0)
    expect(await selection(page)).toEqual([])
    // pinça
    const z0 = (await view(page)).zoom
    await touch(cdp, 'touchStart', [{ x: 180, y: 400 }])
    await touch(cdp, 'touchStart', [{ x: 180, y: 400 }, { x: 220, y: 400 }])
    for (let i = 1; i <= 10; i++) await touch(cdp, 'touchMove', [{ x: 180 - i * 6, y: 400 }, { x: 220 + i * 6, y: 400 }])
    await touch(cdp, 'touchEnd', [{ x: 120, y: 400 }])
    await touch(cdp, 'touchEnd', [])
    expect((await view(page)).zoom).toBeGreaterThan(z0 * 2)
  })

  test('biblioteca e propriedades em folhas: adicionar, editar e desfazer', async ({ page }) => {
    await openMobile(page)
    const before = (await project(page)).items.length
    await page.getByTestId('nav-library').click()
    await expect(page.getByTestId('sheet-library')).toBeVisible()
    await page.getByTestId('lib-poltrona').click()
    await expect(page.getByTestId('sheet-library')).toHaveCount(0)
    expect((await project(page)).items.length).toBe(before + 1)
    await expect(page.getByTestId('mobile-selection')).toContainText('Poltrona')
    await page.getByTestId('m-properties').click()
    await expect(page.getByTestId('sheet-properties')).toBeVisible()
    const w = page.getByTestId('sheet-properties').getByTestId('prop-width')
    await w.fill('0,9')
    await w.press('Enter')
    await expect.poll(async () => (await project(page)).items.at(-1)!.width).toBeCloseTo(0.9, 6)
    await page.getByTestId('sheet-close').click()
    await page.getByTestId('btn-undo').click()
    await expect.poll(async () => (await project(page)).items.at(-1)!.width).toBeCloseTo(0.8, 6)
  })

  test('menu "Mais" reúne projeto, planta e tema', async ({ page }) => {
    await openMobile(page)
    await page.getByTestId('nav-menu').click()
    await expect(page.getByTestId('sheet-menu')).toBeVisible()
    await page.getByTestId('unit-select').selectOption('cm')
    expect((await project(page)).settings.unit).toBe('cm')
    await page.getByTestId('btn-open').click()
    await expect(page.getByTestId('projects-dialog')).toBeVisible()
    await expect(page.getByTestId('project-row')).toHaveCount(1)
  })
  test('perspectiva interna: o controle de toque anda pela casa sem atravessar paredes', async ({ page, context }) => {
    const errors = await openMobile(page)
    const cdp = await context.newCDPSession(page)
    await page.getByTestId('view-3d').click()
    await page.waitForFunction(() => !!window.__CASA_3D__ && window.__CASA_3D__.count('wall-') > 0, null, { timeout: 30_000 })
    await expect(page.getByTestId('walk-pad')).toHaveCount(0)
    await page.getByTestId('cam-interna').click()
    const pad = page.getByTestId('walk-pad')
    await expect(pad).toBeVisible()
    const cam = () => page.evaluate(() => window.__CASA_3D__!.camera()!)
    await page.waitForTimeout(300)
    const c0 = await cam()
    const b = (await pad.boundingBox())!
    const center = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    // empurra para cima (andar para frente) por um instante
    await touch(cdp, 'touchStart', [center])
    await touch(cdp, 'touchMove', [{ x: center.x, y: center.y - 60 }])
    await page.waitForTimeout(500)
    await touch(cdp, 'touchEnd', [])
    const c1 = await cam()
    expect(c1.z).toBeLessThan(c0.z - 0.1)
    expect(c1.y).toBeCloseTo(c0.y, 3) // altura dos olhos não muda
    // continua empurrando bastante: para na parede entre sala e cozinha (y = 3,45 + raio)
    await touch(cdp, 'touchStart', [center])
    await touch(cdp, 'touchMove', [{ x: center.x, y: center.y - 60 }])
    await page.waitForTimeout(4000)
    await touch(cdp, 'touchEnd', [])
    const c2 = await cam()
    expect(c2.z).toBeGreaterThan(3.45 + 0.15)
    // para o lado: vira sem sair do lugar
    await touch(cdp, 'touchStart', [center])
    await touch(cdp, 'touchMove', [{ x: center.x + 60, y: center.y }])
    await page.waitForTimeout(400)
    await touch(cdp, 'touchEnd', [])
    const c3 = await cam()
    expect(Math.hypot(c3.x - c2.x, c3.z - c2.z)).toBeLessThan(0.02)
    expect(Math.abs(c3.tx - c2.tx)).toBeGreaterThan(0.05)
    // ao trocar para outra vista o controle some
    await page.getByTestId('cam-perspectiva').click()
    await expect(page.getByTestId('walk-pad')).toHaveCount(0)
    expect(errors).toEqual([])
  })
})

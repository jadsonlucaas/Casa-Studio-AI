import { expect, type Page } from '@playwright/test'

export type P = {
  id: string
  name: string
  items: { id: string; name: string; catalogId: string; position: { x: number; y: number }; rotation: number; width: number; depth: number; height: number; status: string; finish: { color: string; materialId: string }; sofa?: { sofaType: string; chaiseLength: number; chaiseSide: string; retractState: string; openDepth: number; closedDepth: number } }[]
  walls: { id: string; name: string; start: { x: number; y: number }; end: { x: number; y: number } }[]
  rooms: { id: string; name: string; polygon: { x: number; y: number }[] }[]
  measurements: { a: { x: number; y: number }; b: { x: number; y: number } }[]
  referenceImages: { id: string; name: string; roomId: string | null }[]
  settings: { structureLocked: boolean }
}

export async function openApp(page: Page, errors: string[] = []) {
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`)
  })
  await page.goto('/')
  await expect(page.getByTestId('app-ready')).toBeVisible({ timeout: 30_000 })
  // aguarda a cena 3D montar (modo dividido é o padrão)
  await page.waitForFunction(() => !!window.__CASA_3D__ && window.__CASA_3D__.count('wall-') > 0, null, { timeout: 30_000 })
  return errors
}

export const project = (page: Page) => page.evaluate(() => window.__CASA__!.project() as unknown) as Promise<P>

export async function item(page: Page, name: string) {
  const p = await project(page)
  const it = p.items.find((i) => i.name === name)
  if (!it) throw new Error(`item ${name} não encontrado`)
  return it
}

export async function toScreen(page: Page, x: number, y: number) {
  return page.evaluate(([x, y]) => window.__CASA_2D__!.worldToClient(x, y), [x, y] as const)
}

export async function clickWorld(page: Page, x: number, y: number, opts: { shift?: boolean } = {}) {
  const s = await toScreen(page, x, y)
  if (opts.shift) await page.keyboard.down('Shift')
  await page.mouse.click(s.x, s.y)
  if (opts.shift) await page.keyboard.up('Shift')
}

export async function dragWorld(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const a = await toScreen(page, from.x, from.y)
  const b = await toScreen(page, to.x, to.y)
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  const steps = 12
  for (let i = 1; i <= steps; i++) await page.mouse.move(a.x + ((b.x - a.x) * i) / steps, a.y + ((b.y - a.y) * i) / steps)
  await page.mouse.up()
}

export async function obj3d(page: Page, name: string) {
  return page.evaluate((n) => window.__CASA_3D__!.getObject(n), name)
}

/** Preenche um campo numérico (formato pt-BR) e confirma com Enter. */
export async function setField(page: Page, testId: string, value: string) {
  const f = page.getByTestId(testId)
  await f.fill(value)
  await f.press('Enter')
}

/** PNG 2×2 válido para testes de upload. */
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'base64',
)

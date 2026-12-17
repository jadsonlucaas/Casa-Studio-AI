import { expect, test } from '@playwright/test'
import { clickWorld, item, obj3d, openApp, setField } from './helpers'

test('abre um nicho no armário e ajusta as medidas; aparece no 3D', async ({ page }) => {
  const errors = await openApp(page)
  const pan = await item(page, 'Paneleiro com nichos')
  await clickWorld(page, pan.position.x, pan.position.y)
  await expect(page.getByTestId('prop-name')).toHaveValue('Paneleiro com nichos')
  await page.getByTestId('niche-enabled').click()
  await expect.poll(async () => !!((await item(page, 'Paneleiro com nichos')) as unknown as { niche?: object }).niche).toBe(true)
  await setField(page, 'niche-height', '0,5')
  await setField(page, 'niche-bottom', '1,0')
  await expect
    .poll(async () => ((await item(page, 'Paneleiro com nichos')) as unknown as { niche: { height: number; bottom: number } }).niche)
    .toMatchObject({ height: 0.5, bottom: 1 })
  await expect.poll(async () => (await obj3d(page, `niche-${pan.id}`)) !== null).toBe(true)
  // Desligar remove o nicho.
  await page.getByTestId('niche-enabled').click()
  await expect.poll(async () => ((await item(page, 'Paneleiro com nichos')) as unknown as { niche?: object }).niche).toBeUndefined()
  expect(errors).toEqual([])
})

import { expect, test } from '@playwright/test'
import { openApp, project } from './helpers'

type It = Awaited<ReturnType<typeof project>>['items'][number] & { elevation: number; counter?: { layout: string } }

test('Cuba de embutir: entra no tampo da bancada em L de mármore e fura o tampo no 3D', async ({ page }) => {
  const errors = await openApp(page)
  await page.getByTestId('lib-bancada').click()
  await page.getByTestId('counter-layout').selectOption('L')
  await page.getByTestId('item-material').selectOption('movel_marmore')
  const items = async () => (await project(page)).items as It[]
  await expect.poll(async () => (await items()).at(-1)?.finish.materialId).toBe('movel_marmore')
  const bancada = (await items()).at(-1)!

  // Com a bancada selecionada, a cuba vai para o tampo dela.
  await page.getByTestId('lib-cuba').click()
  await expect(page.getByTestId('prop-name')).toHaveValue('Cuba de embutir')
  const cuba = (await items()).at(-1)!
  expect(cuba.catalogId).toBe('cuba')
  expect(cuba.elevation).toBeCloseTo(bancada.elevation + bancada.height, 6)
  expect(cuba.rotation).toBe(bancada.rotation)

  // A bancada passa a ser desenhada com o furo (tampo extrudado) e a cuba aparece no 3D.
  await page.waitForFunction((id) => !!window.__CASA_3D__!.getObject(`item-${id}`), cuba.id)
  expect(errors).toEqual([])
})

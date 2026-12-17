import { expect, test } from '@playwright/test'
import { openApp, project } from './helpers'

type Counter = { layout: string; returnLength: number; returnWidth: number; side: string }
const lastItem = async (page: Parameters<typeof project>[0]) => {
  const p = await project(page)
  return p.items[p.items.length - 1] as (typeof p.items)[number] & { counter?: Counter }
}

test('Bancada: escolhe o formato em L, ajusta medidas e aplica mármore', async ({ page }) => {
  const errors = await openApp(page)
  await page.getByTestId('lib-bancada').click()
  await expect(page.getByTestId('prop-name')).toHaveValue('Bancada')
  await page.getByTestId('counter-layout').selectOption('L')
  await expect.poll(async () => (await lastItem(page)).counter?.layout).toBe('L')

  await page.getByTestId('counter-return-length').fill('1,8')
  await page.getByTestId('counter-return-length').press('Enter')
  await page.getByTestId('counter-side').selectOption('esquerda')
  await expect.poll(async () => (await lastItem(page)).counter).toMatchObject({ returnLength: 1.8, side: 'esquerda' })
  // O nome continua "Bancada".
  expect((await lastItem(page)).name).toBe('Bancada')

  await page.getByTestId('item-material').selectOption('movel_marmore')
  await expect.poll(async () => (await lastItem(page)).finish.materialId).toBe('movel_marmore')

  // Voltar para reta remove o L.
  await page.getByTestId('counter-layout').selectOption('reta')
  await expect.poll(async () => (await lastItem(page)).counter).toBeUndefined()
  expect(errors).toEqual([])
})

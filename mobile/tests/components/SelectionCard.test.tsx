import { fireEvent, render, screen } from '@testing-library/react-native'
import { router } from 'expo-router'
import { SelectionCard } from '@/features/editor/SelectionCard'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { byName, loadResidence } from '../helpers/fixtures'

describe('SelectionCard', () => {
  it('resume o item e abre as propriedades', async () => {
    const p = loadResidence()
    const mesa = byName(p, 'Mesa de jantar')!
    useUIStore.getState().select({ type: 'item', id: mesa.id })
    await render(<SelectionCard />)
    expect(screen.getByText('Mesa de jantar')).toBeTruthy()
    expect(screen.getByText(/1,30 m × 0,80 m/)).toBeTruthy()
    await fireEvent.press(screen.getByTestId('open-properties'))
    expect(router.push).toHaveBeenCalledWith({ pathname: '/element/[type]/[id]', params: { type: 'item', id: mesa.id } })
  })

  it('gira 90 graus pela ação rápida', async () => {
    const p = loadResidence()
    const mesa = byName(p, 'Mesa de jantar')!
    useUIStore.getState().select({ type: 'item', id: mesa.id })
    await render(<SelectionCard />)
    await fireEvent.press(screen.getByTestId('action-rotate'))
    expect(useProjectStore.getState().project!.items.find((i) => i.id === mesa.id)!.rotation).toBe((mesa.rotation + 90) % 360)
  })
})

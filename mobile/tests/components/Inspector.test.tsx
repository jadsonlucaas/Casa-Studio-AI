import { fireEvent, render, screen } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Inspector } from '@/features/inspector/Inspector'
import { useProjectStore } from '@/stores/projectStore'
import { byName, loadResidence } from '../helpers/fixtures'

const wrap = (ui: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
    {ui}
  </SafeAreaProvider>
)

describe('Inspector (painel de propriedades)', () => {
  it('edita a largura do móvel e registra no histórico', async () => {
    const p = loadResidence()
    const mesa = byName(p, 'Mesa de jantar')!
    await render(wrap(<Inspector selection={{ type: 'item', id: mesa.id }} />))
    expect(screen.getAllByText('Mesa de jantar').length).toBeGreaterThan(0)
    const w = screen.getByTestId('prop-width')
    await fireEvent.changeText(w, '1,40')
    await fireEvent(w, 'endEditing')
    expect(useProjectStore.getState().project!.items.find((i) => i.id === mesa.id)!.width).toBe(1.4)
    expect(useProjectStore.getState().past).toHaveLength(1)
  })

  it('mostra a altura pendente da mesa como provisória', async () => {
    const p = loadResidence()
    const mesa = byName(p, 'Mesa de jantar')!
    await render(wrap(<Inspector selection={{ type: 'item', id: mesa.id }} />))
    expect(screen.getByText('Provisório')).toBeTruthy()
    expect(screen.getByText(/Pendentes: altura/)).toBeTruthy()
  })

  it('não permite editar item bloqueado', async () => {
    const p = loadResidence()
    const mesa = byName(p, 'Mesa de jantar')!
    useProjectStore.getState().apply((x) => ({ ...x, items: x.items.map((i) => (i.id === mesa.id ? { ...i, locked: true } : i)) }))
    await render(wrap(<Inspector selection={{ type: 'item', id: mesa.id }} />))
    expect(screen.getByTestId('prop-width').props.editable).toBe(false)
  })

  it('mostra estado vazio sem seleção', async () => {
    loadResidence()
    await render(wrap(<Inspector selection={null} />))
    expect(screen.getByText('Nada selecionado')).toBeTruthy()
  })
})

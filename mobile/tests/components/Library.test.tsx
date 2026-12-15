import { fireEvent, render, screen } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { router } from 'expo-router'
import LibraryScreen from '@/app/(tabs)/library'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { loadResidence } from '../helpers/fixtures'

const metrics = { frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }

describe('Biblioteca', () => {
  it('busca e adiciona um objeto, voltando para a planta', async () => {
    const p = loadResidence()
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <LibraryScreen />
      </SafeAreaProvider>,
    )
    await fireEvent.changeText(screen.getByTestId('library-search'), 'poltrona')
    await fireEvent.press(await screen.findByTestId('lib-poltrona'))
    const items = useProjectStore.getState().project!.items
    expect(items).toHaveLength(p.items.length + 1)
    expect(items.at(-1)!.catalogId).toBe('poltrona')
    expect(useUIStore.getState().selection?.id).toBe(items.at(-1)!.id)
    expect(router.navigate).toHaveBeenCalledWith('/')
  })

  it('mostra estado vazio quando a busca não encontra nada', async () => {
    loadResidence()
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <LibraryScreen />
      </SafeAreaProvider>,
    )
    await fireEvent.changeText(screen.getByTestId('library-search'), 'zzzz')
    expect(await screen.findByText('Nenhum objeto encontrado')).toBeTruthy()
  })
})

describe('Biblioteca › móvel personalizado', () => {
  it('cria um móvel com nome e medidas informados, marcado como criado pelo usuário', async () => {
    loadResidence()
    await render(
      <SafeAreaProvider initialMetrics={metrics}>
        <LibraryScreen />
      </SafeAreaProvider>,
    )
    await fireEvent.changeText(screen.getByTestId('custom-name'), 'Nicho de TV')
    await fireEvent.changeText(screen.getByTestId('custom-width'), '1,8')
    await fireEvent(screen.getByTestId('custom-width'), 'endEditing')
    await fireEvent.press(screen.getByTestId('add-custom'))
    const it = useProjectStore.getState().project!.items.at(-1)!
    expect(it.name).toBe('Nicho de TV')
    expect(it.width).toBe(1.8)
    expect(it.source).toBe('criado_usuario')
  })
})

import { setStorage } from '@/services/persistence'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { MemoryImageStore, MemoryRepository } from './helpers/memoryStorage'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- fábrica de mock do Jest precisa ser síncrona
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'))

jest.mock('expo-router', () => {
  const router = { push: jest.fn(), navigate: jest.fn(), back: jest.fn(), replace: jest.fn() }
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: jest.fn(() => ({})),
    useIsFocused: () => true,
    Stack: { Screen: () => null },
    Link: ({ children }: { children: unknown }) => children,
  }
})

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}))

beforeEach(() => {
  setStorage({ repository: new MemoryRepository(), images: new MemoryImageStore() })
  useProjectStore.setState({ project: null, past: [], future: [], saveState: 'salvo', lastSavedAt: null, saveError: null })
  useUIStore.setState({ tool: 'select', draft: [], selection: null, toasts: [], showDimensions: true })
})

// lucide-react-native publica apenas ESM (.mjs); nos testes os ícones viram componentes vazios.
jest.mock('lucide-react-native', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native')
  const React = jest.requireActual<typeof import('react')>('react')
  const Icon = (props: { testID?: string }) => React.createElement(View, { testID: props.testID })
  return new Proxy(
    { __esModule: true },
    { get: (target, key) => (key in target ? (target as Record<string | symbol, unknown>)[key] : Icon) },
  )
})

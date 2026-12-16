import { useCallback, useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { bootstrap, openProjectById } from '@/features/projects/projectService'
import { openSpaceStorage } from '@/services/persistence'
import { flushPendingSave, setSaveConflictListener, startAutosave } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'

async function openAndBootstrap() {
  const sync = await import('@/services/sync/syncService')
  await openSpaceStorage(await sync.storedSpace())
  await bootstrap()
  void sync.startSync({
    reload: async () => {
      await bootstrap()
    },
    openProject: openProjectById,
    toast: (m, k) => useUIStore.getState().toast(m, k),
  })
}

/**
 * Abre o banco local da identidade guardada no aparelho (conta ou sem conta), cadastra a residência
 * na primeira execução, liga o salvamento automático e, depois, a sincronização com a nuvem.
 */
export function useBootstrap() {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; error?: string }>({ status: 'loading' })

  const load = useCallback(
    () =>
      openAndBootstrap().then(
        () => setState({ status: 'ready' }),
        (e: unknown) => setState({ status: 'error', error: e instanceof Error ? e.message : String(e) }),
      ),
    [],
  )
  const retry = useCallback(() => {
    setState({ status: 'loading' })
    void load()
  }, [load])

  useEffect(() => {
    void load()
    const stop = startAutosave()
    setSaveConflictListener(() =>
      useUIStore.getState().toast('O projeto foi alterado em outro aparelho enquanto você editava. Suas alterações foram salvas como "cópia de conflito".', 'info'),
    )
    // Grava imediatamente quando o app vai para segundo plano (o sistema pode encerrá-lo).
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') void flushPendingSave()
    })
    return () => {
      sub.remove()
      stop()
    }
  }, [load])

  return { ...state, retry }
}

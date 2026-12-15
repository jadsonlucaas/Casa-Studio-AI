import { useCallback, useEffect, useState } from 'react'
import { AppState } from 'react-native'
import { bootstrap } from '@/features/projects/projectService'
import { flushPendingSave, startAutosave } from '@/stores/projectStore'

/** Abre o banco local, cadastra a residência na primeira execução e liga o salvamento automático. */
export function useBootstrap() {
  const [state, setState] = useState<{ status: 'loading' | 'ready' | 'error'; error?: string }>({ status: 'loading' })

  const load = useCallback(
    () =>
      bootstrap().then(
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

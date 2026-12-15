import { router, Stack, useLocalSearchParams } from 'expo-router'
import { useEffect } from 'react'
import { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { EntityRef } from '@shared/domain/operations'
import { findEntity } from '@shared/domain/operations'
import { ErrorState } from '@/components/ui'
import { Inspector, InspectorActions } from '@/features/inspector/Inspector'
import { useProjectStore } from '@/stores/projectStore'
import { useUIStore } from '@/stores/uiStore'
import { space } from '@/theme'

const TYPES: EntityRef['type'][] = ['item', 'wall', 'opening', 'room', 'measurement']

/** Propriedades do elemento em tela dedicada (celular) — também acessível por deep link. */
export default function ElementScreen() {
  const insets = useSafeAreaInsets()
  const params = useLocalSearchParams<{ type: string; id: string }>()
  const type = TYPES.includes(params.type as EntityRef['type']) ? (params.type as EntityRef['type']) : null
  const ref: EntityRef | null = type && params.id ? { type, id: params.id } : null
  const project = useProjectStore((s) => s.project)
  const selection = useUIStore((s) => s.selection)
  const exists = !!(ref && project && findEntity(project, ref))

  // Mantém a seleção da planta sincronizada com a tela aberta.
  useEffect(() => {
    if (ref && exists && selection?.id !== ref.id) useUIStore.getState().select(ref)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref?.id, exists])

  // Se o usuário navegar para outro elemento pelo painel (ex.: abertura da parede), segue a seleção.
  const current = selection && project && findEntity(project, selection) ? selection : ref

  if (!current || !exists) {
    return (
      <ErrorState
        title="Elemento não encontrado"
        message="Ele pode ter sido excluído ou pertencer a outro projeto."
        onRetry={() => router.back()}
      />
    )
  }
  return (
    <>
      <Stack.Screen options={{ headerRight: () => <InspectorActions selection={current} onDeleted={() => router.back()} /> }} />
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xxxl }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <Inspector selection={current} showHeader={false} onDeleted={() => router.back()} />
      </ScrollView>
    </>
  )
}

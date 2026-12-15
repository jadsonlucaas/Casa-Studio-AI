import { router, Stack, useLocalSearchParams } from 'expo-router'
import { Alert, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Trash2 } from 'lucide-react-native'
import { AppText, Button, CommitTextField, ErrorState, SelectField } from '@/components/ui'
import { LocalPhoto } from '@/features/photos/PhotoThumb'
import { deletePhoto, updatePhoto } from '@/features/photos/photoService'
import { useResponsive } from '@/hooks/useResponsive'
import { useProjectStore } from '@/stores/projectStore'
import { radius, space } from '@/theme'

export default function PhotoScreen() {
  const insets = useSafeAreaInsets()
  const { width, isTablet } = useResponsive()
  const { id } = useLocalSearchParams<{ id: string }>()
  const project = useProjectStore((s) => s.project)
  const img = project?.referenceImages.find((i) => i.id === id)
  if (!project || !img)
    return <ErrorState title="Fotografia não encontrada" message="Ela pode ter sido excluída." onRetry={() => router.back()} />
  const w = Math.min(width, 900) - space.lg * 2
  return (
    <>
      <Stack.Screen options={{ title: img.name }} />
      <ScrollView
        contentContainerStyle={{
          padding: space.lg,
          gap: space.lg,
          paddingBottom: insets.bottom + space.xxl,
          alignSelf: 'center',
          width: '100%',
          maxWidth: 900,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <LocalPhoto
          id={img.id}
          contentFit="contain"
          style={[styles.photo, { width: w, height: isTablet ? w * 0.62 : w * 1.1 }]}
          accessibilityLabel={`Fotografia ${img.name}`}
        />
        <CommitTextField label="Nome" value={img.name} onCommit={(name) => updatePhoto(img.id, { name: name.trim() || img.name })} />
        <SelectField
          label="Ambiente"
          value={img.roomId ?? 'none'}
          options={[{ value: 'none', label: 'Sem ambiente' }, ...project.rooms.map((r) => ({ value: r.id, label: r.name }))]}
          onChange={(v) => updatePhoto(img.id, { roomId: v === 'none' ? null : v })}
        />
        <View style={{ gap: space.xs }}>
          <AppText variant="caption" tone="muted">
            {img.mime} · {(img.size / 1024).toFixed(0)} KB · adicionada em {new Date(img.createdAt).toLocaleString('pt-BR')}
          </AppText>
          <AppText variant="caption" tone="muted">
            A fotografia fica somente neste aparelho e é incluída na exportação do projeto.
          </AppText>
        </View>
        <Button
          variant="danger"
          icon={Trash2}
          label="Excluir fotografia"
          onPress={() =>
            Alert.alert('Excluir fotografia?', `"${img.name}" será apagada deste aparelho. Esta ação não pode ser desfeita.`, [
              { text: 'Cancelar', style: 'cancel' },
              {
                text: 'Excluir',
                style: 'destructive',
                onPress: async () => {
                  await deletePhoto(img.id)
                  router.back()
                },
              },
            ])
          }
        />
      </ScrollView>
    </>
  )
}

const styles = StyleSheet.create({
  photo: { borderRadius: radius.lg, alignSelf: 'center' },
})

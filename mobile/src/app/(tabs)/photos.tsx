import { router, useLocalSearchParams } from 'expo-router'
import { useMemo, useState } from 'react'
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Camera, ImagePlus, Images } from 'lucide-react-native'
import { AppText, Button, EmptyState, ToastHost } from '@/components/ui'
import { LocalPhoto } from '@/features/photos/PhotoThumb'
import { addPhotos } from '@/features/photos/photoService'
import { useResponsive } from '@/hooks/useResponsive'
import { useProjectStore } from '@/stores/projectStore'
import { radius, space, useTheme } from '@/theme'

/** Fotografias de referência por ambiente (câmera ou galeria; armazenadas só no aparelho). */
export default function PhotosScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { columns, width } = useResponsive()
  const params = useLocalSearchParams<{ room?: string }>()
  const project = useProjectStore((s) => s.project)
  const [filter, setFilter] = useState<string>(params.room ?? 'all')
  const [busy, setBusy] = useState(false)

  // Aberto a partir de um ambiente: aplica o filtro desse ambiente.
  const [prevRoom, setPrevRoom] = useState(params.room)
  if (params.room !== prevRoom) {
    setPrevRoom(params.room)
    if (params.room) setFilter(params.room)
  }

  const photos = useMemo(() => {
    const list = project?.referenceImages ?? []
    if (filter === 'all') return list
    if (filter === 'none') return list.filter((i) => !i.roomId)
    return list.filter((i) => i.roomId === filter)
  }, [project, filter])

  const roomForNew = filter !== 'all' && filter !== 'none' ? filter : null
  const add = async (src: 'camera' | 'library') => {
    setBusy(true)
    try {
      await addPhotos(src, roomForNew)
    } finally {
      setBusy(false)
    }
  }
  const gap = space.sm
  const tile = (Math.min(width, 1100) - space.lg * 2 - gap * (columns - 1)) / columns
  const chips = [
    { id: 'all', name: 'Todas' },
    ...(project?.rooms.map((r) => ({ id: r.id, name: r.name })) ?? []),
    { id: 'none', name: 'Sem ambiente' },
  ]

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.top, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
          {chips.map((c) => {
            const active = filter === c.id
            return (
              <Pressable
                key={c.id}
                onPress={() => setFilter(c.id)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                style={[
                  styles.chip,
                  { backgroundColor: active ? colors.accent : colors.surfaceAlt, borderColor: active ? colors.accent : colors.border },
                ]}
              >
                <AppText variant="label" style={{ color: active ? colors.accentFg : colors.text }}>
                  {c.name}
                </AppText>
              </Pressable>
            )
          })}
        </ScrollView>
        <View style={styles.actions}>
          <Button
            style={{ flex: 1 }}
            icon={Camera}
            label="Fotografar"
            onPress={() => void add('camera')}
            loading={busy}
            testID="photo-camera"
          />
          <Button
            style={{ flex: 1 }}
            variant="secondary"
            icon={ImagePlus}
            label="Da galeria"
            onPress={() => void add('library')}
            disabled={busy}
            testID="photo-library"
          />
        </View>
      </View>
      <FlatList
        key={columns}
        data={photos}
        numColumns={columns}
        keyExtractor={(i) => i.id}
        columnWrapperStyle={columns > 1 ? { gap } : undefined}
        contentContainerStyle={{
          padding: space.lg,
          gap,
          paddingBottom: insets.bottom + space.xxl,
          maxWidth: 1100,
          width: '100%',
          alignSelf: 'center',
        }}
        ListEmptyComponent={
          <EmptyState
            icon={Images}
            title="Nenhuma fotografia aqui"
            message="Fotografe os ambientes ou escolha imagens da galeria para comparar com a planta. As fotos ficam somente neste aparelho."
          />
        }
        renderItem={({ item }) => {
          const room = project?.rooms.find((r) => r.id === item.roomId)
          return (
            <Pressable
              onPress={() => router.push({ pathname: '/photo/[id]', params: { id: item.id } })}
              accessibilityRole="button"
              accessibilityLabel={`Fotografia ${item.name}${room ? `, ${room.name}` : ''}`}
              style={{ width: tile }}
            >
              <LocalPhoto id={item.id} style={[styles.thumb, { width: tile, height: tile * 0.78 }]} />
              <AppText variant="footnote" numberOfLines={1} style={{ marginTop: space.xs }}>
                {item.name}
              </AppText>
              <AppText variant="caption" tone="muted" numberOfLines={1}>
                {room?.name ?? 'Sem ambiente'}
              </AppText>
            </Pressable>
          )
        }}
      />
      <ToastHost />
    </View>
  )
}

const styles = StyleSheet.create({
  top: { padding: space.lg, gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  chip: {
    paddingHorizontal: space.md,
    minHeight: 34,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  actions: { flexDirection: 'row', gap: space.sm },
  thumb: { borderRadius: radius.md },
})

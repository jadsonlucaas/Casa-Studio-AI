import { router } from 'expo-router'
import { useMemo, useState } from 'react'
import { Pressable, SectionList, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Plus, Search, SearchX } from 'lucide-react-native'
import { CATALOG, GROUP_LABEL, type CatalogEntry, type LibraryGroup } from '@shared/domain/catalog'
import { formatLength } from '@shared/domain/units'
import { AppText, EmptyState, SelectField } from '@/components/ui'
import { addCatalogItem } from '@/features/library/addItem'
import { CustomItemForm } from '@/features/library/CustomItemForm'
import { useResponsive } from '@/hooks/useResponsive'
import { useProjectStore } from '@/stores/projectStore'
import { HIT, radius, space, type as typeScale, useTheme } from '@/theme'

/** Biblioteca de 51 objetos paramétricos (mesmo catálogo da web), com busca e inserção por toque. */
export default function LibraryScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { isTablet } = useResponsive()
  const project = useProjectStore((s) => s.project)
  const [q, setQ] = useState('')
  const [roomId, setRoomId] = useState<string>('auto')
  const unit = project?.settings.unit ?? 'm'

  const sections = useMemo(() => {
    const t = q.trim().toLowerCase()
    const groups = new Map<LibraryGroup, CatalogEntry[]>()
    for (const c of CATALOG) {
      if (t && !c.name.toLowerCase().includes(t) && !c.category.toLowerCase().includes(t)) continue
      groups.set(c.group, [...(groups.get(c.group) ?? []), c])
    }
    return [...groups.entries()].map(([g, data]) => ({ key: g, title: GROUP_LABEL[g], data }))
  }, [q])

  const add = (c: CatalogEntry) => {
    const item = addCatalogItem(c, {}, roomId === 'auto' ? null : roomId)
    if (item) router.navigate('/')
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={[styles.top, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
        <View style={[styles.search, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
          <Search size={18} color={colors.textMuted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Buscar objeto…"
            placeholderTextColor={colors.textSubtle}
            accessibilityLabel="Buscar objeto na biblioteca"
            clearButtonMode="while-editing"
            style={[typeScale.body, { flex: 1, color: colors.text, minHeight: HIT }]}
            testID="library-search"
          />
        </View>
        {project && project.rooms.length > 0 && (
          <SelectField
            label="Inserir no ambiente"
            value={roomId}
            options={[
              { value: 'auto', label: 'Primeiro ambiente da planta' },
              ...project.rooms.map((r) => ({ value: r.id, label: r.name })),
            ]}
            onChange={setRoomId}
          />
        )}
        <AppText variant="caption" tone="muted">
          Os objetos só entram no projeto quando você toca em adicionar. Modelos genéricos e proporcionais, não representam produtos reais.
        </AppText>
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(c) => c.id}
        stickySectionHeadersEnabled
        initialNumToRender={20}
        contentContainerStyle={{
          paddingBottom: insets.bottom + space.xl,
          alignSelf: 'center',
          width: '100%',
          maxWidth: isTablet ? 760 : undefined,
        }}
        ListEmptyComponent={
          <EmptyState icon={SearchX} title="Nenhum objeto encontrado" message="Tente outro termo, como “sofá”, “mesa” ou “armário”." />
        }
        ListFooterComponent={
          q.trim() ? undefined : (
            <CustomItemForm unit={unit} roomId={roomId === 'auto' ? null : roomId} onAdded={() => router.navigate('/')} />
          )
        }
        renderSectionHeader={({ section }) => (
          <View style={[styles.sectionHead, { backgroundColor: colors.bg }]}>
            <AppText variant="overline" tone="muted" accessibilityRole="header">
              {section.title}
            </AppText>
          </View>
        )}
        renderItem={({ item: c }) => (
          <Pressable
            onPress={() => add(c)}
            accessibilityRole="button"
            accessibilityLabel={`Adicionar ${c.name}, ${formatLength(c.width, unit)} por ${formatLength(c.depth, unit)}`}
            testID={`lib-${c.id}`}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={[styles.swatch, { backgroundColor: c.color, borderColor: colors.border }]} />
            <View style={{ flex: 1 }}>
              <AppText variant="body">{c.name}</AppText>
              <AppText variant="footnote" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>
                {formatLength(c.width, unit)} × {formatLength(c.depth, unit)} × {formatLength(c.height, unit)} · {c.category}
              </AppText>
            </View>
            <View style={[styles.add, { backgroundColor: colors.accentSoft }]}>
              <Plus size={18} color={colors.accent} />
            </View>
          </Pressable>
        )}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  top: { padding: space.lg, gap: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  sectionHead: { paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.sm },
  row: {
    marginHorizontal: space.lg,
    marginBottom: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    minHeight: 60,
  },
  swatch: { width: 28, height: 28, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth },
  add: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
})

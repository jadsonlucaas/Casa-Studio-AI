import { router } from 'expo-router'
import { useMemo } from 'react'
import { SectionList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { polygonArea, wallLength } from '@shared/domain/geometry'
import type { EntityRef } from '@shared/domain/operations'
import { isProvisional } from '@shared/domain/schema'
import { formatArea, formatLength } from '@shared/domain/units'
import { AppText, Badge, ListRow } from '@/components/ui'
import { OPENING_KIND_LABEL } from '@/features/inspector/labels'
import { useProjectStore } from '@/stores/projectStore'
import { space, useTheme } from '@/theme'

interface Row {
  ref: EntityRef
  title: string
  subtitle: string
  provisional: boolean
  planned: boolean
}

/** Lista hierárquica de todos os elementos: alternativa acessível à planta para leitores de tela. */
export default function ElementsScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const project = useProjectStore((s) => s.project)
  const sections = useMemo(() => {
    if (!project) return []
    const u = project.settings.unit
    const s: { title: string; data: Row[] }[] = [
      {
        title: 'Ambientes',
        data: project.rooms.map((r) => ({
          ref: { type: 'room', id: r.id },
          title: r.name,
          subtitle: formatArea(polygonArea(r.polygon)),
          provisional: isProvisional(r),
          planned: r.status === 'planejado',
        })),
      },
      {
        title: 'Paredes',
        data: project.walls.map((w) => ({
          ref: { type: 'wall', id: w.id },
          title: w.name,
          subtitle: `${formatLength(wallLength(w), u)} · esp. ${formatLength(w.thickness, u)}`,
          provisional: isProvisional(w),
          planned: w.status === 'planejado',
        })),
      },
      {
        title: 'Portas, janelas e passagens',
        data: project.openings.map((o) => ({
          ref: { type: 'opening', id: o.id },
          title: o.name,
          subtitle: `${OPENING_KIND_LABEL[o.kind]} · ${formatLength(o.width, u)} × ${formatLength(o.height, u)}`,
          provisional: isProvisional(o),
          planned: o.status === 'planejado',
        })),
      },
      {
        title: 'Móveis e objetos',
        data: project.items.map((i) => ({
          ref: { type: 'item', id: i.id },
          title: i.name,
          subtitle: `${i.category} · ${formatLength(i.width, u)} × ${formatLength(i.depth, u)}`,
          provisional: isProvisional(i),
          planned: i.status === 'planejado',
        })),
      },
      {
        title: 'Medições',
        data: project.measurements.map((m) => ({
          ref: { type: 'measurement', id: m.id },
          title: m.name,
          subtitle: formatLength(Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y), u),
          provisional: false,
          planned: false,
        })),
      },
    ]
    return s.filter((x) => x.data.length)
  }, [project])
  return (
    <SectionList
      sections={sections}
      keyExtractor={(r) => r.ref.id}
      contentContainerStyle={{ paddingBottom: insets.bottom + space.xl, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      renderSectionHeader={({ section }) => (
        <View style={{ paddingHorizontal: space.lg, paddingTop: space.lg, paddingBottom: space.xs, backgroundColor: colors.bg }}>
          <AppText variant="overline" tone="muted" accessibilityRole="header">
            {section.title} ({section.data.length})
          </AppText>
        </View>
      )}
      renderItem={({ item }) => (
        <View style={{ backgroundColor: colors.surface }}>
          <ListRow
            title={item.title}
            subtitle={item.subtitle}
            chevron
            right={
              <View style={{ flexDirection: 'row', gap: 4 }}>
                {item.planned && <Badge tone="planned" label="Planejado" />}
                {item.provisional && <Badge tone="provisional" label="Provisório" />}
              </View>
            }
            onPress={() => router.push({ pathname: '/element/[type]/[id]', params: { type: item.ref.type, id: item.ref.id } })}
          />
        </View>
      )}
    />
  )
}

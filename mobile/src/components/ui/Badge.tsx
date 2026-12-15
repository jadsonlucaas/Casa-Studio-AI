import { StyleSheet, View } from 'react-native'
import { radius, space, useTheme } from '@/theme'
import { AppText } from './AppText'

export type BadgeTone = 'neutral' | 'accent' | 'planned' | 'provisional' | 'existing' | 'danger' | 'proposal'

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: BadgeTone }) {
  const { colors } = useTheme()
  const map = {
    neutral: [colors.surfaceAlt, colors.textMuted],
    accent: [colors.accentSoft, colors.accent],
    planned: [colors.plannedSoft, colors.planned],
    provisional: [colors.provisionalSoft, colors.provisional],
    existing: [colors.existingSoft, colors.existing],
    danger: [colors.dangerSoft, colors.danger],
    proposal: [colors.plannedSoft, colors.proposal],
  } as const
  const [bg, fg] = map[tone]
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <AppText variant="caption" weight="600" style={{ color: fg }} numberOfLines={1}>
        {label}
      </AppText>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: space.sm, paddingVertical: 2, borderRadius: radius.pill, alignSelf: 'flex-start' },
})

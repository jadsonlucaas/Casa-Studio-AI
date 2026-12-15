import type { ComponentType, ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { ChevronRight, type LucideProps } from 'lucide-react-native'
import { HIT, space, useTheme } from '@/theme'
import { AppText } from './AppText'

export interface ListRowProps {
  title: string
  subtitle?: string
  icon?: ComponentType<LucideProps>
  iconColor?: string
  left?: ReactNode
  right?: ReactNode
  onPress?: () => void
  onLongPress?: () => void
  chevron?: boolean
  destructive?: boolean
  selected?: boolean
  divider?: boolean
  testID?: string
  accessibilityHint?: string
}

export function ListRow({
  title,
  subtitle,
  icon: Icon,
  iconColor,
  left,
  right,
  onPress,
  onLongPress,
  chevron,
  destructive,
  selected,
  divider = true,
  testID,
  accessibilityHint,
}: ListRowProps) {
  const { colors } = useTheme()
  const content = (
    <View style={[styles.row, divider && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}>
      {left}
      {Icon ? <Icon size={20} color={destructive ? colors.danger : (iconColor ?? colors.textMuted)} /> : null}
      <View style={styles.texts}>
        <AppText
          variant="body"
          numberOfLines={2}
          style={destructive ? { color: colors.danger } : selected ? { color: colors.accent, fontWeight: '600' } : undefined}
        >
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="footnote" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right}
      {chevron ? <ChevronRight size={18} color={colors.textSubtle} /> : null}
    </View>
  )
  if (!onPress && !onLongPress) return content
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => ({ backgroundColor: pressed ? colors.surfaceAlt : 'transparent' })}
    >
      {content}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: {
    minHeight: HIT + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
  },
  texts: { flex: 1, gap: 2 },
})

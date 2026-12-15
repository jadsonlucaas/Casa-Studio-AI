import type { ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { radius, space, useTheme } from '@/theme'
import { AppText } from './AppText'

export function Card({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, padded && { padding: space.lg }, style]}>
      {children}
    </View>
  )
}

/** Seção com título em caixa alta (equivalente às seções dos painéis da web). */
export function Section({
  title,
  right,
  children,
  style,
}: {
  title: string
  right?: ReactNode
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) {
  return (
    <View style={[styles.section, style]}>
      <View style={styles.sectionHead}>
        <AppText variant="overline" tone="muted" accessibilityRole="header">
          {title}
        </AppText>
        {right}
      </View>
      <Card>{children}</Card>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  section: { gap: space.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xs, minHeight: 20 },
})

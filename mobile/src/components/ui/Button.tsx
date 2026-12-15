import type { ComponentType } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native'
import type { LucideProps } from 'lucide-react-native'
import { HIT, radius, space, useTheme } from '@/theme'
import { AppText } from './AppText'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'

export interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string
  variant?: Variant
  icon?: ComponentType<LucideProps>
  loading?: boolean
  size?: 'md' | 'sm'
  block?: boolean
  style?: StyleProp<ViewStyle>
}

export function Button({ label, variant = 'primary', icon: Icon, loading, size = 'md', block, disabled, style, ...rest }: ButtonProps) {
  const { colors } = useTheme()
  const palette = {
    primary: { bg: colors.accent, fg: colors.accentFg, border: colors.accent },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.border },
    ghost: { bg: 'transparent', fg: colors.text, border: 'transparent' },
    danger: { bg: colors.dangerSoft, fg: colors.danger, border: colors.dangerSoft },
    soft: { bg: colors.accentSoft, fg: colors.accent, border: colors.accentSoft },
  }[variant]
  const isDisabled = disabled || loading
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      hitSlop={size === 'sm' ? 6 : 0}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: size === 'sm' ? 36 : HIT,
          paddingHorizontal: size === 'sm' ? space.md : space.lg,
          backgroundColor: palette.bg,
          borderColor: palette.border,
          opacity: isDisabled ? 0.5 : pressed ? 0.82 : 1,
          alignSelf: block ? 'stretch' : 'auto',
        },
        style,
      ]}
      {...rest}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={palette.fg} />
        ) : Icon ? (
          <Icon size={size === 'sm' ? 16 : 18} color={palette.fg} strokeWidth={2} />
        ) : null}
        <AppText variant={size === 'sm' ? 'label' : 'bodyStrong'} style={{ color: palette.fg }} numberOfLines={1}>
          {label}
        </AppText>
      </View>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm },
})

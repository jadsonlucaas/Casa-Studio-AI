import type { ComponentType } from 'react'
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import type { LucideProps } from 'lucide-react-native'
import { HIT, radius, useTheme } from '@/theme'

export interface IconButtonProps {
  icon: ComponentType<LucideProps>
  /** Obrigatório: lido pelo leitor de tela (VoiceOver/TalkBack). */
  label: string
  onPress?: () => void
  onLongPress?: () => void
  disabled?: boolean
  active?: boolean
  tone?: 'default' | 'danger' | 'accent'
  variant?: 'ghost' | 'filled' | 'surface'
  size?: number
  style?: StyleProp<ViewStyle>
  testID?: string
}

export function IconButton({
  icon: Icon,
  label,
  onPress,
  onLongPress,
  disabled,
  active,
  tone = 'default',
  variant = 'ghost',
  size = HIT,
  style,
  testID,
}: IconButtonProps) {
  const { colors } = useTheme()
  const fg = active ? colors.accentFg : tone === 'danger' ? colors.danger : tone === 'accent' ? colors.accent : colors.text
  const bg = active ? colors.accent : variant === 'filled' ? colors.surfaceAlt : variant === 'surface' ? colors.surface : 'transparent'
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      hitSlop={4}
      style={({ pressed }) => [
        styles.base,
        { width: size, height: size, backgroundColor: bg, opacity: disabled ? 0.35 : pressed ? 0.7 : 1 },
        variant === 'surface' && { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
        style,
      ]}
    >
      <Icon size={20} color={fg} strokeWidth={2} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
})

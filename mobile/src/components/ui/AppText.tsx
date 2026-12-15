import { Text, type TextProps, type TextStyle } from 'react-native'
import { type as typeScale, useTheme } from '@/theme'

type Variant = keyof typeof typeScale
type Tone = 'default' | 'muted' | 'subtle' | 'accent' | 'danger' | 'planned' | 'provisional' | 'existing' | 'inverse'

export interface AppTextProps extends TextProps {
  variant?: Variant
  tone?: Tone
  align?: TextStyle['textAlign']
  weight?: TextStyle['fontWeight']
}

/** Texto tipográfico do design system (respeita o tamanho de fonte de acessibilidade do sistema). */
export function AppText({ variant = 'body', tone = 'default', align, weight, style, ...rest }: AppTextProps) {
  const { colors } = useTheme()
  const color = {
    default: colors.text,
    muted: colors.textMuted,
    subtle: colors.textSubtle,
    accent: colors.accent,
    danger: colors.danger,
    planned: colors.planned,
    provisional: colors.provisional,
    existing: colors.existing,
    inverse: colors.accentFg,
  }[tone]
  return (
    <Text
      maxFontSizeMultiplier={1.6}
      {...rest}
      style={[
        typeScale[variant],
        { color },
        align ? { textAlign: align } : null,
        weight ? { fontWeight: weight } : null,
        variant === 'overline' ? { textTransform: 'uppercase' } : null,
        style,
      ]}
    />
  )
}

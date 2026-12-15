import { Pressable, StyleSheet, View } from 'react-native'
import { radius, space, useTheme } from '@/theme'
import { AppText } from './AppText'

export interface SegmentedProps<T extends string> {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  disabled?: boolean
  accessibilityLabel: string
}

export function Segmented<T extends string>({ value, options, onChange, disabled, accessibilityLabel }: SegmentedProps<T>) {
  const { colors } = useTheme()
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={[styles.wrap, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: active, disabled: !!disabled }}
            accessibilityLabel={o.label}
            disabled={disabled}
            onPress={() => onChange(o.value)}
            style={[styles.item, active && [{ backgroundColor: colors.surface }, styles.activeShadow], disabled && { opacity: 0.5 }]}
          >
            <AppText
              variant="label"
              numberOfLines={1}
              style={{ color: active ? colors.text : colors.textMuted, fontWeight: active ? '600' : '500' }}
            >
              {o.label}
            </AppText>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', borderRadius: radius.md, padding: 3, borderWidth: StyleSheet.hairlineWidth },
  item: { flex: 1, minHeight: 34, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.sm },
  activeShadow: { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
})

import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native'
import { HIT, radius, space, type as typeScale, useTheme } from '@/theme'
import { Field } from './Field'

const SWATCHES = [
  '#ECE3D0',
  '#F2F0EA',
  '#CFCFCB',
  '#FFFFFF',
  '#E9E5DC',
  '#D9CBB3',
  '#A77B52',
  '#9A6A42',
  '#6F5440',
  '#8A8580',
  '#7D6E63',
  '#3B3B3B',
  '#151515',
  '#C4C7C9',
  '#2563EB',
  '#0F766E',
  '#B91C1C',
  '#D97706',
]

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

/** Cor por amostras + código hexadecimal (o seletor de cor do navegador não existe no celular). */
export function ColorField({
  label,
  value,
  onCommit,
  disabled,
}: {
  label: string
  value: string
  onCommit: (hex: string) => void
  disabled?: boolean
}) {
  const { colors } = useTheme()
  const [text, setText] = useState(value)
  const [error, setError] = useState<string | null>(null)
  const [prev, setPrev] = useState(value)
  if (value !== prev) {
    setPrev(value)
    setText(value)
  }
  const commit = () => {
    const t = text.trim().startsWith('#') ? text.trim() : `#${text.trim()}`
    if (!HEX.test(t)) {
      setError('Use o formato #RRGGBB.')
      setText(value)
      return
    }
    setError(null)
    if (t.toLowerCase() !== value.toLowerCase()) onCommit(t.toLowerCase())
  }
  return (
    <Field label={label} error={error}>
      <View style={styles.row}>
        <View style={[styles.preview, { backgroundColor: value, borderColor: colors.border }]} accessibilityLabel={`Cor atual ${value}`} />
        <TextInput
          value={text}
          onChangeText={setText}
          onEndEditing={commit}
          onSubmitEditing={commit}
          editable={!disabled}
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={`${label} em hexadecimal`}
          style={[styles.input, typeScale.body, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.swatches}>
        {SWATCHES.map((c) => (
          <Pressable
            key={c}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Aplicar cor ${c}`}
            onPress={() => onCommit(c.toLowerCase())}
            style={[
              styles.swatch,
              {
                backgroundColor: c,
                borderColor: c.toLowerCase() === value.toLowerCase() ? colors.accent : colors.border,
                borderWidth: c.toLowerCase() === value.toLowerCase() ? 3 : 1,
              },
            ]}
          />
        ))}
      </ScrollView>
    </Field>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.sm, alignItems: 'center' },
  preview: { width: HIT, height: HIT, borderRadius: radius.md, borderWidth: 1 },
  input: { flex: 1, minHeight: HIT, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, fontVariant: ['tabular-nums'] },
  swatches: { gap: space.sm, paddingVertical: space.xs },
  swatch: { width: 34, height: 34, borderRadius: 17 },
})

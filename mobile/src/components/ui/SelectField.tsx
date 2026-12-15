import { useMemo, useState } from 'react'
import { Pressable, StyleSheet, TextInput, View } from 'react-native'
import { Check, ChevronDown, Search } from 'lucide-react-native'
import { HIT, radius, space, type as typeScale, useTheme } from '@/theme'
import { AppText } from './AppText'
import { Field } from './Field'
import { Sheet } from './Sheet'

export interface SelectOption<T extends string> {
  value: T
  label: string
  description?: string
  color?: string
}

/** Seletor móvel: abre um bottom sheet com busca (substitui os <select> da web). */
export function SelectField<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
  searchable,
  testID,
}: {
  label: string
  value: T
  options: SelectOption<T>[]
  onChange: (v: T) => void
  disabled?: boolean
  searchable?: boolean
  testID?: string
}) {
  const { colors } = useTheme()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const current = options.find((o) => o.value === value)
  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase()
    return t ? options.filter((o) => o.label.toLowerCase().includes(t)) : options
  }, [q, options])
  return (
    <Field label={label}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? 'nenhum'}`}
        accessibilityHint="Abre a lista de opções"
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[
          styles.box,
          { borderColor: colors.border, backgroundColor: disabled ? colors.surfaceAlt : colors.surface, opacity: disabled ? 0.6 : 1 },
        ]}
      >
        {current?.color ? <View style={[styles.swatch, { backgroundColor: current.color, borderColor: colors.border }]} /> : null}
        <AppText variant="body" numberOfLines={1} style={{ flex: 1 }}>
          {current?.label ?? '—'}
        </AppText>
        <ChevronDown size={18} color={colors.textMuted} />
      </Pressable>
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        {searchable && (
          <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
            <Search size={18} color={colors.textMuted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder="Buscar"
              placeholderTextColor={colors.textSubtle}
              accessibilityLabel="Buscar opção"
              style={[typeScale.body, { flex: 1, color: colors.text, paddingVertical: space.sm }]}
            />
          </View>
        )}
        <View>
          {filtered.map((o) => {
            const active = o.value === value
            return (
              <Pressable
                key={o.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={o.label}
                onPress={() => {
                  onChange(o.value)
                  setOpen(false)
                  setQ('')
                }}
                style={({ pressed }) => [
                  styles.option,
                  { borderBottomColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' },
                ]}
              >
                {o.color ? <View style={[styles.swatch, { backgroundColor: o.color, borderColor: colors.border }]} /> : null}
                <View style={{ flex: 1 }}>
                  <AppText variant="body" style={active ? { color: colors.accent, fontWeight: '600' } : undefined}>
                    {o.label}
                  </AppText>
                  {o.description ? (
                    <AppText variant="footnote" tone="muted">
                      {o.description}
                    </AppText>
                  ) : null}
                </View>
                {active && <Check size={18} color={colors.accent} />}
              </Pressable>
            )
          })}
          {filtered.length === 0 && (
            <AppText tone="muted" style={{ paddingVertical: space.lg }}>
              Nenhuma opção encontrada.
            </AppText>
          )}
        </View>
      </Sheet>
    </Field>
  )
}

const styles = StyleSheet.create({
  box: {
    minHeight: HIT,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  option: {
    minHeight: HIT + 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: space.sm,
  },
  swatch: { width: 20, height: 20, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
})

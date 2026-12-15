import { useState } from 'react'
import { StyleSheet, TextInput, View } from 'react-native'
import { formatLength, fromUnit, parseNumber, toUnit, UNIT_DECIMALS } from '@shared/domain/units'
import type { Unit } from '@shared/domain/schema'
import { HIT, radius, space, type as typeScale, useTheme } from '@/theme'
import { AppText } from './AppText'
import { Field } from './Field'

export interface NumberFieldProps {
  label: string
  /** Valor em METROS (unidade interna) ou valor puro quando `kind` não é comprimento. */
  value: number
  onCommit: (v: number) => void
  kind?: 'length' | 'angle' | 'ratio' | 'count'
  unit?: Unit
  min?: number
  max?: number
  disabled?: boolean
  hint?: string
  testID?: string
}

const fmt = (n: number, decimals: number) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: decimals, useGrouping: false }).format(n)

/**
 * Campo numérico com unidade: aceita "3,5" ou "3.5", converte da unidade exibida (m/cm/mm)
 * para metros e só confirma ao terminar a edição. Valores fora do intervalo são rejeitados com mensagem.
 */
export function NumberField({ label, value, onCommit, kind = 'length', unit = 'm', min, max, disabled, hint, testID }: NumberFieldProps) {
  const { colors } = useTheme()
  const display = (v: number) =>
    kind === 'length'
      ? fmt(toUnit(v, unit), UNIT_DECIMALS[unit] + 1)
      : kind === 'angle'
        ? fmt(v, 1)
        : kind === 'count'
          ? String(Math.round(v))
          : fmt(v, 2)
  const [text, setText] = useState(display(value))
  const [error, setError] = useState<string | null>(null)
  const [focused, setFocused] = useState(false)

  // Valor ou unidade alterados por fora (desfazer, troca de unidade): atualiza o texto se não estiver em edição.
  const key = `${value}|${unit}`
  const [prevKey, setPrevKey] = useState(key)
  if (key !== prevKey && !focused) {
    setPrevKey(key)
    setText(display(value))
  }

  const suffix = kind === 'length' ? unit : kind === 'angle' ? '°' : ''

  const commit = () => {
    setFocused(false)
    const n = parseNumber(text)
    if (n === null) {
      setError('Digite um número válido.')
      setText(display(value))
      return
    }
    let v = kind === 'length' ? fromUnit(n, unit) : n
    if (kind === 'count') v = Math.round(v)
    if (min !== undefined && v < min) {
      setError(`Mínimo: ${kind === 'length' ? formatLength(min, unit) : fmt(min, 2)}.`)
      setText(display(value))
      return
    }
    if (max !== undefined && v > max) {
      setError(`Máximo: ${kind === 'length' ? formatLength(max, unit) : fmt(max, 2)}.`)
      setText(display(value))
      return
    }
    setError(null)
    if (Math.abs(v - value) > 1e-9) onCommit(v)
    else setText(display(value))
  }

  return (
    <Field label={label} error={error} hint={hint}>
      <View
        style={[
          styles.box,
          {
            borderColor: error ? colors.danger : focused ? colors.accent : colors.border,
            backgroundColor: disabled ? colors.surfaceAlt : colors.surface,
          },
        ]}
      >
        <TextInput
          testID={testID}
          accessibilityLabel={`${label}${suffix ? ` em ${suffix === '°' ? 'graus' : suffix}` : ''}`}
          value={text}
          editable={!disabled}
          onFocus={() => setFocused(true)}
          onChangeText={(t) => {
            setText(t)
            if (error) setError(null)
          }}
          onEndEditing={commit}
          onSubmitEditing={commit}
          keyboardType={kind === 'count' ? 'number-pad' : 'decimal-pad'}
          returnKeyType="done"
          selectTextOnFocus
          style={[styles.input, typeScale.body, { color: colors.text }]}
        />
        {suffix ? (
          <AppText variant="footnote" tone="muted" style={styles.suffix}>
            {suffix}
          </AppText>
        ) : null}
      </View>
    </Field>
  )
}

const styles = StyleSheet.create({
  box: { minHeight: HIT, borderWidth: 1, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, paddingHorizontal: space.md, paddingVertical: space.sm, fontVariant: ['tabular-nums'] },
  suffix: { paddingRight: space.md },
})

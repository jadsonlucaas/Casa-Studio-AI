import { StyleSheet, TextInput, type TextInputProps } from 'react-native'
import { HIT, radius, space, type as typeScale, useTheme } from '@/theme'
import { Field } from './Field'

export interface TextFieldProps extends TextInputProps {
  label: string
  error?: string | null
  hint?: string
}

export function TextField({ label, error, hint, style, editable = true, ...rest }: TextFieldProps) {
  const { colors } = useTheme()
  return (
    <Field label={label} error={error} hint={hint}>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.textSubtle}
        editable={editable}
        style={[
          styles.input,
          typeScale.body,
          {
            color: colors.text,
            backgroundColor: editable ? colors.surface : colors.surfaceAlt,
            borderColor: error ? colors.danger : colors.border,
          },
          style,
        ]}
        {...rest}
      />
    </Field>
  )
}

const styles = StyleSheet.create({
  input: { minHeight: HIT, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: space.sm },
})

import { StyleSheet, Switch, View } from 'react-native'
import { HIT, space, useTheme } from '@/theme'
import { AppText } from './AppText'

export function SwitchRow({
  label,
  description,
  value,
  onChange,
  disabled,
  testID,
}: {
  label: string
  description?: string
  value: boolean
  onChange: (b: boolean) => void
  disabled?: boolean
  testID?: string
}) {
  const { colors } = useTheme()
  return (
    <View style={styles.row}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="body">{label}</AppText>
        {description ? (
          <AppText variant="footnote" tone="muted">
            {description}
          </AppText>
        ) : null}
      </View>
      <Switch
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors.accent, false: colors.borderStrong }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={colors.borderStrong}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { minHeight: HIT, flexDirection: 'row', alignItems: 'center', gap: space.md },
})

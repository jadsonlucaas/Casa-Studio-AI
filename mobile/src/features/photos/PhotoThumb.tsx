import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { Image } from 'expo-image'
import { ImageOff } from 'lucide-react-native'
import { getImageStore } from '@/services/persistence'
import { useTheme } from '@/theme'

/** Resolve a URI local da fotografia e exibe com cache e transição suave (expo-image). */
export function LocalPhoto({
  id,
  style,
  contentFit = 'cover',
  accessibilityLabel,
}: {
  id: string
  style?: object
  contentFit?: 'cover' | 'contain'
  accessibilityLabel?: string
}) {
  const { colors } = useTheme()
  const [uri, setUri] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    let alive = true
    void getImageStore()
      .uriOf(id)
      .then((u) => alive && setUri(u))
      .catch(() => alive && setUri(null))
    return () => {
      alive = false
    }
  }, [id])
  if (uri === null)
    return (
      <View
        style={[style, styles.missing, { backgroundColor: colors.surfaceAlt }]}
        accessibilityLabel="Arquivo da fotografia não encontrado"
      >
        <ImageOff size={22} color={colors.textMuted} />
      </View>
    )
  return (
    <Image
      source={uri ? { uri } : undefined}
      style={[style, { backgroundColor: colors.surfaceAlt }]}
      contentFit={contentFit}
      transition={150}
      recyclingKey={id}
      accessibilityLabel={accessibilityLabel}
    />
  )
}

const styles = StyleSheet.create({
  missing: { alignItems: 'center', justifyContent: 'center' },
})

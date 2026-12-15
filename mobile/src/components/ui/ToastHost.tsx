import { Pressable, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CheckCircle2, Info, XCircle } from 'lucide-react-native'
import Animated, { FadeInUp, FadeOutDown } from 'react-native-reanimated'
import { useUIStore } from '@/stores/uiStore'
import { elevation, radius, space, useTheme } from '@/theme'
import { AppText } from './AppText'

/** Mensagens de retorno das operações (sucesso, aviso, erro), anunciadas ao leitor de tela. */
export function ToastHost({ bottomOffset = 0 }: { bottomOffset?: number }) {
  const toasts = useUIStore((s) => s.toasts)
  const dismiss = useUIStore((s) => s.dismissToast)
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  if (!toasts.length) return null
  return (
    <View pointerEvents="box-none" style={[styles.host, { bottom: insets.bottom + bottomOffset + space.lg }]}>
      {toasts.map((t) => {
        const Icon = t.kind === 'sucesso' ? CheckCircle2 : t.kind === 'erro' ? XCircle : Info
        const tint = t.kind === 'sucesso' ? colors.existing : t.kind === 'erro' ? colors.danger : colors.accent
        return (
          <Animated.View key={t.id} entering={FadeInUp.duration(160)} exiting={FadeOutDown.duration(140)}>
            <Pressable
              onPress={() => dismiss(t.id)}
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              accessibilityLabel={t.text}
              accessibilityHint="Toque para dispensar"
              style={[styles.toast, elevation.md, { backgroundColor: colors.surfaceRaised, borderColor: colors.border }]}
            >
              <Icon size={18} color={tint} />
              <AppText variant="footnote" style={{ flex: 1 }}>
                {t.text}
              </AppText>
            </Pressable>
          </Animated.View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: space.lg, right: space.lg, gap: space.sm, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'center',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 560,
  },
})

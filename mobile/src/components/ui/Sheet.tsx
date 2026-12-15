import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { X } from 'lucide-react-native'
import { radius, space, useTheme } from '@/theme'
import { useResponsive } from '@/hooks/useResponsive'
import { AppText } from './AppText'
import { IconButton } from './IconButton'

/**
 * Bottom sheet nativo (Modal) para escolhas e formulários curtos.
 * Em tablets é exibido como painel centralizado, em vez de ocupar toda a largura.
 */
export function Sheet({
  visible,
  title,
  onClose,
  children,
  scroll = true,
}: {
  visible: boolean
  title: string
  onClose: () => void
  children: ReactNode
  scroll?: boolean
}) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { isTablet } = useResponsive()
  return (
    <Modal
      visible={visible}
      transparent
      animationType={isTablet ? 'fade' : 'slide'}
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.backdrop, isTablet && styles.center]}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={onClose}
          accessibilityLabel="Fechar"
          accessibilityRole="button"
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, space.lg) },
            isTablet ? styles.tablet : styles.phone,
          ]}
        >
          {!isTablet && <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />}
          <View style={styles.header}>
            <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>
              {title}
            </AppText>
            <IconButton icon={X} label="Fechar" onPress={onClose} />
          </View>
          {scroll ? (
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.body, { flex: 1 }]}>{children}</View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  center: { justifyContent: 'center', alignItems: 'center' },
  sheet: { maxHeight: '88%' },
  phone: { borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  tablet: { width: 520, borderRadius: radius.xl, maxHeight: '80%' },
  grabber: { width: 40, height: 5, borderRadius: 3, alignSelf: 'center', marginTop: space.sm },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: space.xl, paddingRight: space.sm, paddingTop: space.sm },
  body: { paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.md },
})

import { Platform, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AppText, Section } from '@/components/ui'
import { InfoRow } from '@/features/inspector/common'
import { APP_ENV, APP_VARIANT, APP_VERSION } from '@/config/app'
import { space } from '@/theme'

export default function AboutScreen() {
  const insets = useSafeAreaInsets()
  return (
    <ScrollView
      contentContainerStyle={{
        padding: space.lg,
        gap: space.xl,
        paddingBottom: insets.bottom + space.xxl,
        maxWidth: 760,
        width: '100%',
        alignSelf: 'center',
      }}
    >
      <Section title="Aplicativo">
        <View>
          <InfoRow label="Versão" value={APP_VERSION} />
          <InfoRow label="Ambiente" value={APP_ENV} />
          <InfoRow label="Variante de instalação" value={APP_VARIANT} />
          <InfoRow label="Plataforma" value={`${Platform.OS} ${String(Platform.Version)}`} />
        </View>
      </Section>
      <Section title="Privacidade (LGPD)">
        <View style={{ gap: space.sm }}>
          <AppText variant="footnote">
            O Casa Studio AI funciona no seu aparelho mesmo sem internet. Projetos ficam em um banco SQLite local e as fotografias em uma
            pasta privada do aplicativo, separados por conta.
          </AppText>
          <AppText variant="footnote">
            A conta é opcional. Sem conta, nada sai do aparelho (exceto quando você exporta um arquivo). Com conta, os projetos e as
            fotografias dessa conta são enviados à nuvem (Supabase, acesso restrito à própria conta) para abrir no notebook e no celular.
            Não há rastreamento nem anúncios.
          </AppText>
          <AppText variant="footnote">
            A câmera e a galeria são usadas somente quando você adiciona fotografias de referência. Para apagar tudo, exclua os projetos ou
            desinstale o aplicativo.
          </AppText>
        </View>
      </Section>
      <Section title="Fidelidade">
        <AppText variant="footnote">
          Medidas não confirmadas aparecem como provisórias (contorno laranja tracejado) e os elementos planejados em azul. Confirme cada
          medida no painel de propriedades.
        </AppText>
      </Section>
    </ScrollView>
  )
}

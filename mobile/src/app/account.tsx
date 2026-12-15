import { useEffect, useState } from 'react'
import { Alert, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { CopyPlus, LogOut, RefreshCw } from 'lucide-react-native'
import { AppText, Button, Section, Segmented, TextField } from '@/components/ui'
import {
  importLocalProjectsToAccount,
  listLocalOnlyProjects,
  runSync,
  signIn,
  signOut,
  signUp,
  syncLabel,
  useSyncStore,
} from '@/services/sync/syncService'
import { openProjectById } from '@/features/projects/projectService'
import { useUIStore } from '@/stores/uiStore'
import { space } from '@/theme'

/** Conta e sincronização entre aparelhos (mesma conta da versão web). */
export default function AccountScreen() {
  const insets = useSafeAreaInsets()
  const { enabled, email, status, error, pending, pendingImages, conflicts, lastSyncAt } = useSyncStore()
  const toast = useUIStore((s) => s.toast)
  const [mode, setMode] = useState<'entrar' | 'criar'>('entrar')
  const [form, setForm] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [localOnly, setLocalOnly] = useState<{ id: string; name: string }[]>([])

  useEffect(() => {
    let alive = true
    listLocalOnlyProjects()
      .then((l) => alive && setLocalOnly(l.map((x) => ({ id: x.id, name: x.name }))))
      .catch(() => alive && setLocalOnly([]))
    return () => {
      alive = false
    }
  }, [email])

  const submit = async () => {
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'entrar') {
        const err = await signIn(form.email, form.password)
        if (err) setMsg(err)
        else toast('Conectado. Sincronizando seus projetos…', 'sucesso')
      } else {
        const r = await signUp(form.email, form.password)
        if (r.error) setMsg(r.error)
        else if (r.needsConfirmation) {
          setMsg('Conta criada. Abra o e-mail de confirmação e toque no link; depois volte e use “Entrar”.')
          setMode('entrar')
        }
      }
    } finally {
      setBusy(false)
    }
  }

  const doImport = () =>
    Alert.alert(
      'Importar projetos para a conta',
      `Copiar ${localOnly.length} projeto(s) deste aparelho para a conta conectada? Os originais continuam no espaço sem conta.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Importar cópias',
          onPress: async () => {
            const ids = await importLocalProjectsToAccount(localOnly.map((p) => p.id))
            if (ids[0]) await openProjectById(ids[0])
            setLocalOnly([])
            toast(`${ids.length} projeto(s) importado(s) para a conta.`, 'sucesso')
          },
        },
      ],
    )

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, gap: space.xl, paddingBottom: insets.bottom + space.xxl, maxWidth: 760, width: '100%', alignSelf: 'center' }}
      keyboardShouldPersistTaps="handled"
    >
      {!enabled ? (
        <Section title="Sincronização">
          <AppText variant="footnote">A sincronização está desligada nesta versão. Os projetos ficam salvos apenas neste aparelho.</AppText>
        </Section>
      ) : email ? (
        <>
          <Section title="Conta conectada">
            <View style={{ gap: space.sm }}>
              <AppText weight="600" testID="account-email">
                {email}
              </AppText>
              <AppText variant="footnote" tone={status === 'erro' ? 'danger' : status === 'conflito' || status === 'pendente' ? 'provisional' : 'muted'} testID="account-status">
                {syncLabel(status, email, pending)}
                {lastSyncAt && status !== 'sincronizando' ? ` · última às ${new Date(lastSyncAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
              </AppText>
              {error ? <AppText variant="footnote" tone="danger">{error}</AppText> : null}
              {pendingImages > 0 ? <AppText variant="footnote" tone="provisional">{pendingImages} fotografia(s) ainda não baixada(s). Nova tentativa automática.</AppText> : null}
              {conflicts.length > 0 ? (
                <AppText variant="footnote" tone="provisional">
                  {conflicts.length} conflito(s) na última sincronização. Nenhuma versão foi descartada: veja os projetos “(cópia de conflito)”.
                </AppText>
              ) : null}
              <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
                <Button label="Sincronizar agora" icon={RefreshCw} loading={status === 'sincronizando'} onPress={() => void runSync()} testID="account-sync-now" />
                <Button
                  label="Sair da conta"
                  variant="secondary"
                  icon={LogOut}
                  onPress={async () => {
                    await signOut()
                    toast('Desconectado. Os projetos da conta continuam guardados no espaço dela neste aparelho.', 'info')
                  }}
                  testID="account-signout"
                />
              </View>
            </View>
          </Section>
          {email && localOnly.length > 0 && (
            <Section title="Projetos sem conta neste aparelho">
              <View style={{ gap: space.sm }}>
                <AppText variant="footnote">
                  {localOnly.length} projeto(s) foram criados sem conta. Eles não são enviados automaticamente. Se quiser, importe uma cópia para esta conta.
                </AppText>
                <Button label="Importar cópias para a conta" variant="secondary" icon={CopyPlus} onPress={doImport} testID="account-import-local" />
              </View>
            </Section>
          )}
        </>
      ) : (
        <Section title="Entrar para sincronizar">
          <View style={{ gap: space.md }}>
            <AppText variant="footnote">Use a mesma conta no notebook e no celular. Sem conta, o app continua funcionando só neste aparelho.</AppText>
            <Segmented
              accessibilityLabel="Entrar ou criar conta"
              value={mode}
              onChange={(v) => setMode(v as 'entrar' | 'criar')}
              options={[
                { value: 'entrar', label: 'Entrar' },
                { value: 'criar', label: 'Criar conta' },
              ]}
            />
            <TextField label="E-mail" value={form.email} onChangeText={(v) => setForm({ ...form, email: v })} autoCapitalize="none" keyboardType="email-address" autoComplete="email" testID="account-email-input" />
            <TextField label="Senha" value={form.password} onChangeText={(v) => setForm({ ...form, password: v })} secureTextEntry autoComplete={mode === 'criar' ? 'new-password' : 'current-password'} testID="account-password-input" />
            {msg ? <AppText variant="footnote" tone="danger">{msg}</AppText> : null}
            <Button label={mode === 'entrar' ? 'Entrar e sincronizar' : 'Criar conta'} loading={busy} onPress={() => void submit()} testID="account-submit" />
          </View>
        </Section>
      )}
    </ScrollView>
  )
}

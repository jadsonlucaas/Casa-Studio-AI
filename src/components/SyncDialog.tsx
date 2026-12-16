import { useEffect, useState } from 'react'
import { Cloud, CloudOff, Loader2, RefreshCw, AlertTriangle, CheckCircle2, CopyPlus } from 'lucide-react'
import { useUIStore } from '../store/uiStore'
import { acknowledgeConflicts, runSync, signIn, signOut, signUp, syncLabel, useSyncStore } from '../sync/syncStore'
import { confirmAction } from '../store/hooks'
import { importLocalProjectsToAccount, listLocalOnlyProjects, openProjectById } from '../store/projectActions'
import { Button, Dialog, Field, inputCls, cn } from './ui/primitives'

export function SyncIcon({ size = 16 }: { size?: number }) {
  const status = useSyncStore((s) => s.status)
  const email = useSyncStore((s) => s.email)
  if (!email) return <CloudOff size={size} />
  if (status === 'sincronizando') return <Loader2 size={size} className="animate-spin" />
  if (status === 'erro') return <AlertTriangle size={size} className="text-danger" />
  if (status === 'offline') return <CloudOff size={size} className="text-provisional" />
  if (status === 'conflito' || status === 'pendente') return <Cloud size={size} className="text-provisional" />
  return <Cloud size={size} className="text-accent" />
}

export function SyncDialog() {
  const open = useUIStore((s) => s.dialog === 'sync')
  const setDialog = useUIStore((s) => s.setDialog)
  const toast = useUIStore((s) => s.toast)
  const { email, status, lastSyncAt, error, enabled, pending, pendingImages, conflicts } = useSyncStore()
  const [mode, setMode] = useState<'entrar' | 'criar'>('entrar')
  const [form, setForm] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'erro' | 'info'; text: string } | null>(null)
  const close = () => {
    acknowledgeConflicts()
    setDialog(null)
  }

  const submit = async () => {
    setBusy(true)
    setMsg(null)
    try {
      if (mode === 'entrar') {
        const err = await signIn(form.email, form.password)
        if (err) setMsg({ tone: 'erro', text: err })
        else {
          toast('Conectado. Sincronizando seus projetos…', 'sucesso')
          setForm({ email: '', password: '' })
        }
      } else {
        const r = await signUp(form.email, form.password)
        if (r.error) setMsg({ tone: 'erro', text: r.error })
        else if (r.needsConfirmation) {
          setMsg({ tone: 'info', text: 'Conta criada. Abra o e-mail de confirmação que enviamos e toque no link; depois volte aqui e use “Entrar”.' })
          setMode('entrar')
        } else toast('Conta criada e conectada. Sincronizando…', 'sucesso')
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={close} title="Sincronização entre aparelhos" width={460} testId="sync-dialog">
      {!enabled ? (
        <p className="text-muted">A sincronização está desligada nesta versão. Os projetos ficam salvos apenas neste aparelho.</p>
      ) : email ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3 rounded-lg border border-border p-3">
            <SyncIcon size={20} />
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium" data-testid="sync-email">
                {email}
              </div>
              <div className={cn('text-[12px] text-muted', status === 'erro' && 'text-danger')} data-testid="sync-status">
                {syncLabel(status, email, pending)}
                {lastSyncAt && status !== 'sincronizando' ? ` · última às ${new Date(lastSyncAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : ''}
              </div>
            </div>
          </div>
          {error && <p className="text-[12px] text-danger">{error}</p>}
          {pendingImages > 0 && <p className="text-[12px] text-provisional" data-testid="sync-pending-images">{pendingImages} fotografia(s) ainda não baixada(s) neste aparelho. Nova tentativa automática.</p>}
          {conflicts.length > 0 && (
            <p className="rounded-md bg-provisional/10 px-2 py-1 text-[12px] text-provisional" data-testid="sync-conflicts">
              {conflicts.length} conflito(s) na última sincronização. Nenhuma versão foi descartada: procure os projetos marcados como “(cópia de conflito)” em Projetos.
            </p>
          )}
          <LocalImport />
          <p className="text-[12px] text-muted">
            Entre com esta mesma conta no notebook e no celular. Cada alteração é salva primeiro no aparelho e enviada à nuvem em seguida; o outro aparelho recebe ao abrir o app ou em até 30 segundos.
          </p>
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={async () => {
                await signOut()
                toast('Desconectado. Os projetos continuam salvos neste aparelho.', 'info')
              }}
              data-testid="sync-signout"
            >
              Sair da conta
            </Button>
            <Button variant="accent" disabled={status === 'sincronizando'} onClick={() => void runSync()} data-testid="sync-now">
              <RefreshCw size={14} /> Sincronizar agora
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <p className="text-[12.5px] text-muted">Entre com uma conta para ver no celular o que foi salvo no notebook (e vice-versa). Sem conta, o app continua funcionando só neste aparelho.</p>
          <div className="flex rounded-md border border-border p-0.5" role="group">
            <Button type="button" size="sm" variant="ghost" className="flex-1" active={mode === 'entrar'} onClick={() => setMode('entrar')}>
              Entrar
            </Button>
            <Button type="button" size="sm" variant="ghost" className="flex-1" active={mode === 'criar'} onClick={() => setMode('criar')} data-testid="sync-mode-create">
              Criar conta
            </Button>
          </div>
          <Field label="E-mail">
            <input className={cn(inputCls, 'max-sm:h-10 max-sm:text-[16px]')} type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} onKeyDown={(e) => e.stopPropagation()} data-testid="sync-email-input" />
          </Field>
          <Field label="Senha" hint={mode === 'criar' ? 'Mínimo de 6 caracteres.' : undefined}>
            <input
              className={cn(inputCls, 'max-sm:h-10 max-sm:text-[16px]')}
              type="password"
              autoComplete={mode === 'criar' ? 'new-password' : 'current-password'}
              required
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              onKeyDown={(e) => e.stopPropagation()}
              data-testid="sync-password-input"
            />
          </Field>
          {msg && (
            <p className={cn('flex items-start gap-1.5 text-[12px]', msg.tone === 'erro' ? 'text-danger' : 'text-fg')} data-testid="sync-message">
              {msg.tone === 'erro' ? <AlertTriangle size={14} className="mt-px shrink-0" /> : <CheckCircle2 size={14} className="mt-px shrink-0 text-accent" />}
              {msg.text}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>
              Agora não
            </Button>
            <Button type="submit" variant="accent" disabled={busy} data-testid="sync-submit">
              {busy && <Loader2 size={14} className="animate-spin" />}
              {mode === 'entrar' ? 'Entrar e sincronizar' : 'Criar conta'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}

/** Importação EXPLÍCITA (com confirmação) de projetos criados sem conta para a conta conectada. */
function LocalImport() {
  const open = useUIStore((s) => s.dialog === 'sync')
  const toast = useUIStore((s) => s.toast)
  const [items, setItems] = useState<{ id: string; name: string }[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!open) return
    let alive = true
    listLocalOnlyProjects()
      .then((l) => alive && setItems(l.map((x) => ({ id: x.id, name: x.name }))))
      .catch(() => alive && setItems([]))
    return () => {
      alive = false
    }
  }, [open])
  if (!items.length) return null
  return (
    <div className="rounded-lg border border-border p-3 text-[12px]" data-testid="sync-local-import">
      <p className="mb-2 text-muted">
        Este aparelho tem {items.length} projeto(s) criado(s) sem conta. Eles não são enviados automaticamente. Se quiser, importe uma cópia para esta conta.
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        data-testid="sync-local-import-btn"
        onClick={async () => {
          const ok = await confirmAction({
            title: 'Importar projetos para a conta',
            message: `Copiar ${items.length} projeto(s) deste aparelho para a conta conectada? Os originais continuam no espaço sem conta. As cópias serão enviadas à nuvem.`,
            confirmLabel: 'Importar cópias',
          })
          if (!ok) return
          setBusy(true)
          try {
            const copies = await importLocalProjectsToAccount(items.map((i) => i.id))
            if (copies[0]) await openProjectById(copies[0].id)
            toast(`${copies.length} projeto(s) importado(s) para a conta.`, 'sucesso')
            setItems([])
          } catch (e) {
            toast(e instanceof Error ? e.message : String(e), 'erro')
          } finally {
            setBusy(false)
          }
        }}
      >
        <CopyPlus size={14} /> Importar cópias para a conta
      </Button>
    </div>
  )
}

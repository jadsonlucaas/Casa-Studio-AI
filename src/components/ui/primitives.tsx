/**
 * Componentes de interface no estilo shadcn/ui (Tailwind + variantes),
 * escritos localmente para não depender do CLI do shadcn nem de rede.
 */
import { forwardRef, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { X } from 'lucide-react'
import { parseNumber, toUnit, fromUnit, UNIT_DECIMALS } from '../../domain/units'
import type { Unit } from '../../domain/schema'

export const cn = (...a: Parameters<typeof clsx>) => twMerge(clsx(...a))

type Variant = 'default' | 'ghost' | 'outline' | 'accent' | 'danger'
const variants: Record<Variant, string> = {
  default: 'bg-panel-2 hover:bg-border/60 border border-border',
  ghost: 'hover:bg-panel-2',
  outline: 'border border-border hover:bg-panel-2',
  accent: 'bg-accent text-accent-fg hover:opacity-90',
  danger: 'bg-danger text-white hover:opacity-90',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?: 'sm' | 'md' | 'icon'
  active?: boolean
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button({ variant = 'default', size = 'md', active, className, ...rest }, ref) {
  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-md text-[13px] font-medium transition-colors disabled:opacity-40',
        size === 'sm' && 'h-7 px-2 text-xs',
        size === 'md' && 'h-8 px-3',
        size === 'icon' && 'h-8 w-8',
        variants[variant],
        active && 'bg-accent/15 text-accent ring-1 ring-accent/40',
        className,
      )}
      {...rest}
    />
  )
})

/** Tooltip simples com rótulo e atalho (aparece ao passar o mouse/foco). */
export function Tip({ label, shortcut, children, side = 'bottom' }: { label: string; shortcut?: string; children: ReactNode; side?: 'bottom' | 'top' | 'right' }) {
  return (
    <span className="group relative inline-flex">
      {children}
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-50 hidden whitespace-nowrap rounded-md bg-fg px-2 py-1 text-[11px] text-bg shadow-lg group-hover:block group-focus-within:block',
          side === 'bottom' && 'left-1/2 top-full mt-1.5 -translate-x-1/2',
          side === 'top' && 'bottom-full left-1/2 mb-1.5 -translate-x-1/2',
          side === 'right' && 'left-full top-1/2 ml-1.5 -translate-y-1/2',
        )}
      >
        {label}
        {shortcut && <kbd className="ml-2 rounded bg-bg/20 px-1 font-mono">{shortcut}</kbd>}
      </span>
    </span>
  )
}

export function IconButton({ label, shortcut, icon, side, ...rest }: ButtonProps & { label: string; shortcut?: string; icon: ReactNode; side?: 'bottom' | 'top' | 'right' }) {
  return (
    <Tip label={label} shortcut={shortcut} side={side}>
      <Button variant="ghost" size="icon" aria-label={label} {...rest}>
        {icon}
      </Button>
    </Tip>
  )
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={cn('flex flex-col gap-1', className)}>
      <span className="text-[11px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-muted">{hint}</span>}
    </label>
  )
}

export const inputCls = 'h-8 w-full rounded-md border border-border bg-panel px-2 text-[13px] outline-none focus:border-accent disabled:opacity-50'

export function TextInput({ value, onCommit, disabled, testId, placeholder }: { value: string; onCommit: (v: string) => void; disabled?: boolean; testId?: string; placeholder?: string }) {
  const [v, setV] = useState(value)
  const dirty = useRef(false)
  useEffect(() => {
    setV(value)
    dirty.current = false
  }, [value])
  return (
    <input
      data-testid={testId}
      className={inputCls}
      value={v}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => {
        dirty.current = true
        setV(e.target.value)
      }}
      onBlur={() => {
        if (dirty.current && v !== value) onCommit(v)
        dirty.current = false
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') setV(value)
        e.stopPropagation()
      }}
    />
  )
}

/**
 * Campo numérico com unidade. Valor interno sempre em metros; exibido/digitado na unidade do projeto.
 * Confirma ao sair do campo ou pressionar Enter.
 */
export function LengthInput({
  meters,
  unit,
  onCommit,
  disabled,
  min = 0.001,
  max = 100,
  testId,
  allowNegative,
}: {
  meters: number
  unit: Unit
  onCommit: (m: number) => void
  disabled?: boolean
  min?: number
  max?: number
  testId?: string
  allowNegative?: boolean
}) {
  const fmt = (m: number) => toUnit(m, unit).toFixed(UNIT_DECIMALS[unit] + 1).replace(/0$/, '').replace('.', ',')
  const [text, setText] = useState(fmt(meters))
  const [err, setErr] = useState(false)
  const dirty = useRef(false)
  useEffect(() => {
    setText(fmt(meters))
    setErr(false)
    dirty.current = false
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meters, unit])
  const commit = () => {
    if (!dirty.current) return
    const n = parseNumber(text)
    if (n === null) return (setErr(true), undefined)
    const m = fromUnit(n, unit)
    const lo = allowNegative ? -max : min
    if (m < lo || m > max) return (setErr(true), undefined)
    setErr(false)
    dirty.current = false
    if (Math.abs(m - meters) > 1e-7) onCommit(m)
  }
  return (
    <div className="relative">
      <input
        data-testid={testId}
        inputMode="decimal"
        className={cn(inputCls, 'pr-9', err && 'border-danger')}
        value={text}
        disabled={disabled}
        onChange={(e) => {
          dirty.current = true
          setText(e.target.value)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit()
            if (!dirty.current) (e.target as HTMLInputElement).blur()
          }
          if (e.key === 'Escape') {
            dirty.current = false
            setText(fmt(meters))
          }
          e.stopPropagation()
        }}
        aria-invalid={err}
      />
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted">{unit}</span>
    </div>
  )
}

export function NumberInput({ value, onCommit, disabled, step = 1, suffix, testId, min, max }: { value: number; onCommit: (n: number) => void; disabled?: boolean; step?: number; suffix?: string; testId?: string; min?: number; max?: number }) {
  const [text, setText] = useState(String(value).replace('.', ','))
  const dirty = useRef(false)
  useEffect(() => {
    setText(String(Math.round(value * 1000) / 1000).replace('.', ','))
    dirty.current = false
  }, [value])
  const commit = () => {
    if (!dirty.current) return
    dirty.current = false
    let n = parseNumber(text)
    if (n === null) return setText(String(value).replace('.', ','))
    if (min !== undefined) n = Math.max(min, n)
    if (max !== undefined) n = Math.min(max, n)
    if (n !== value) onCommit(n)
    else setText(String(value).replace('.', ','))
  }
  return (
    <div className="relative">
      <input
        data-testid={testId}
        className={cn(inputCls, suffix && 'pr-7')}
        value={text}
        step={step}
        disabled={disabled}
        onChange={(e) => {
          dirty.current = true
          setText(e.target.value)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            commit()
            ;(e.target as HTMLInputElement).blur()
          }
          e.stopPropagation()
        }}
      />
      {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[11px] text-muted">{suffix}</span>}
    </div>
  )
}

export function Select<T extends string>({ value, options, onChange, disabled, testId }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean; testId?: string }) {
  return (
    <select data-testid={testId} className={cn(inputCls, 'pr-6')} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  )
}

export function Toggle({ checked, onChange, label, disabled, testId }: { checked: boolean; onChange: (b: boolean) => void; label: string; disabled?: boolean; testId?: string }) {
  return (
    <label className={cn('flex cursor-pointer select-none items-center justify-between gap-2 py-0.5', disabled && 'opacity-50')}>
      <span>{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={testId}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn('relative h-5 w-9 rounded-full transition-colors', checked ? 'bg-accent' : 'bg-border')}
      >
        <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', checked ? 'left-[18px]' : 'left-0.5')} />
      </button>
    </label>
  )
}

export function ColorInput({ value, onChange, disabled, testId }: { value: string; onChange: (c: string) => void; disabled?: boolean; testId?: string }) {
  const [v, setV] = useState(value)
  useEffect(() => setV(value), [value])
  return (
    <div className="flex items-center gap-2">
      <input
        type="color"
        data-testid={testId}
        className="h-8 w-10 cursor-pointer rounded border border-border bg-panel p-0.5"
        value={v}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v !== value && onChange(v)}
        // "change" dispara ao fechar o seletor nativo
        onInput={(e) => setV((e.target as HTMLInputElement).value)}
        ref={(el) => {
          if (!el) return
          el.onchange = () => onChange(el.value)
        }}
      />
      <span className="font-mono text-[11px] text-muted">{v.toUpperCase()}</span>
    </div>
  )
}

export function Dialog({ open, onClose, title, children, width = 560, testId }: { open: boolean; onClose: () => void; title: string; children: ReactNode; width?: number; testId?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  // onClose costuma ser uma função nova a cada renderização; guardá-la numa ref evita que o
  // efeito rode de novo a cada tecla digitada e devolva o foco à janela (tirando-o do campo).
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const prev = document.activeElement as HTMLElement | null
    ref.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      prev?.focus?.()
    }
  }, [open])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-2 sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
        className="fade-in flex max-h-[92dvh] sm:max-h-[88vh] w-full flex-col overflow-hidden rounded-xl border border-border bg-panel shadow-2xl outline-none"
        style={{ maxWidth: width }}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          <Button variant="ghost" size="icon" aria-label="Fechar" onClick={onClose}>
            <X size={16} />
          </Button>
        </div>
        <div className="scroll-thin overflow-auto p-4">{children}</div>
      </div>
    </div>
  )
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="border-b border-border px-3 py-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted">{title}</h3>
        {right}
      </div>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  )
}

export function Badge({ children, tone = 'neutral', title }: { children: ReactNode; tone?: 'neutral' | 'existing' | 'planned' | 'provisional' | 'proposal'; title?: string }) {
  const tones = {
    neutral: 'bg-panel-2 text-muted border-border',
    existing: 'bg-existing/10 text-existing border-existing/30',
    planned: 'bg-planned/10 text-planned border-planned/30',
    provisional: 'bg-provisional/10 text-provisional border-provisional/40',
    proposal: 'bg-purple-500/10 text-purple-600 border-purple-500/30 dark:text-purple-300',
  }
  return (
    <span title={title} className={cn('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium', tones[tone])}>
      {children}
    </span>
  )
}

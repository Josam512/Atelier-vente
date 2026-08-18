/** Briques d'interface communes aux deux surfaces. */

import type { ReactNode, SelectHTMLAttributes } from 'react'

export function cx(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(' ')
}

export function Eyebrow({ children }: { children: ReactNode }) {
  return <span className="eyebrow">{children}</span>
}

export function Pill({ children, tone = 'neutre' }: { children: ReactNode; tone?: 'neutre' | 'brass' | 'jade' | 'rust' }) {
  const tones = {
    neutre: '',
    brass: 'pill-brass',
    jade: 'border-jade-500/40 bg-jade-500/10 text-jade-500',
    rust: 'border-rust-500/40 bg-rust-500/10 text-rust-500',
  }
  return <span className={cx('pill', tones[tone])}>{children}</span>
}

/** Liste deroulante numerique : la saisie optique se fait au clic, pas au clavier. */
export function NumberSelect({
  value,
  onChange,
  options,
  format,
  placeholder = '—',
  className,
  ...rest
}: {
  value: number | null
  onChange: (value: number | null) => void
  options: number[]
  format?: (value: number) => string
  placeholder?: string
} & Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange'>) {
  return (
    <select
      {...rest}
      className={cx('field num appearance-none pr-8', className)}
      style={{
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 12'%3E%3Cpath d='M3 4.5 6 8l3-3.5' fill='none' stroke='%238C94A3' stroke-width='1.4' stroke-linecap='round'/%3E%3C/svg%3E\")",
        backgroundRepeat: 'no-repeat',
        backgroundPosition: 'right 10px center',
        backgroundSize: '12px',
      }}
      value={value == null ? '' : String(value)}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
    >
      <option value="">{placeholder}</option>
      {options.map((o) => (
        <option key={o} value={o}>
          {format ? format(o) : o}
        </option>
      ))}
    </select>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  hint?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between gap-4 rounded-lg border border-white/8 bg-white/[0.02] px-4 py-3 text-left transition-colors hover:border-white/16"
    >
      <span className="min-w-0">
        <span className="block text-sm text-ivory">{label}</span>
        {hint && <span className="mt-0.5 block text-xs leading-relaxed text-ink-300">{hint}</span>}
      </span>
      <span
        className={cx(
          'relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200',
          checked ? 'bg-brass-500' : 'bg-ink-600',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-5 w-5 rounded-full bg-ivory transition-transform duration-200 ease-swift',
            checked ? 'translate-x-[22px]' : 'translate-x-0.5',
          )}
        />
      </span>
    </button>
  )
}

export function EmptyState({
  title,
  message,
  action,
  icon = '◍',
}: {
  title: string
  message: string
  action?: ReactNode
  icon?: string
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl2 border border-dashed border-white/10 px-8 py-14 text-center">
      <span className="mb-4 text-3xl text-ink-500">{icon}</span>
      <h3 className="display-2 mb-2 text-ivory">{title}</h3>
      <p className="max-w-md text-sm leading-relaxed text-ink-300">{message}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  )
}

export function Metric({
  label,
  value,
  hint,
  tone = 'neutre',
}: {
  label: string
  value: ReactNode
  hint?: string
  tone?: 'neutre' | 'positif' | 'alerte'
}) {
  const tones = {
    neutre: 'text-ivory',
    positif: 'text-jade-500',
    alerte: 'text-rust-500',
  }
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] px-4 py-3">
      <div className="eyebrow mb-1.5">{label}</div>
      <div className={cx('num text-xl font-medium', tones[tone])}>{value}</div>
      {hint && <div className="mt-1 text-xs text-ink-400">{hint}</div>}
    </div>
  )
}

export function ProgressBar({ value, max = 100 }: { value: number; max?: number }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-white/8">
      <div
        className="h-full rounded-full bg-brass-500 transition-[width] duration-300 ease-swift"
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}

/** Bandeau d'information honnete : ce que le logiciel sait, et ce qu'il ignore. */
export function Notice({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warn' | 'ok'
  title?: string
  children: ReactNode
}) {
  const tones = {
    info: 'border-white/10 bg-white/[0.03] text-ink-200',
    warn: 'border-rust-500/30 bg-rust-500/[0.07] text-ivory',
    ok: 'border-jade-500/30 bg-jade-500/[0.07] text-ivory',
  }
  return (
    <div className={cx('rounded-xl border px-4 py-3 text-sm leading-relaxed', tones[tone])}>
      {title && <div className="mb-1 font-medium text-ivory">{title}</div>}
      {children}
    </div>
  )
}

/** Briques propres a la surface administration. */

import type { ReactNode } from 'react'
import { cx } from '../shared/primitives'

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-2xl leading-tight">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-sm text-console-mute">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

export function Card({
  title,
  description,
  actions,
  children,
  className,
}: {
  title?: string
  description?: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cx('console-card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-console-line px-5 py-3.5">
          <div>
            {title && <h2 className="text-sm font-semibold">{title}</h2>}
            {description && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-console-mute">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="p-5">{children}</div>
    </section>
  )
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string
  hint?: string
  children: ReactNode
  className?: string
}) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-2xs font-semibold uppercase tracking-[0.1em] text-console-mute">
        {label}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-console-mute">{hint}</span>}
    </label>
  )
}

export function Stat({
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
  const tones = { neutre: '', positif: 'text-jade-600', alerte: 'text-rust-600' }
  return (
    <div className="console-card p-4">
      <div className="text-2xs font-semibold uppercase tracking-[0.1em] text-console-mute">{label}</div>
      <div className={cx('num mt-1.5 text-2xl font-medium', tones[tone])}>{value}</div>
      {hint && <div className="mt-1 text-xs text-console-mute">{hint}</div>}
    </div>
  )
}

export function Banner({
  tone = 'info',
  title,
  children,
}: {
  tone?: 'info' | 'warn' | 'ok'
  title?: string
  children: ReactNode
}) {
  const tones = {
    info: 'border-console-accent/25 bg-console-accentSoft text-console-text',
    warn: 'border-rust-500/30 bg-rust-500/[0.08] text-console-text',
    ok: 'border-jade-500/30 bg-jade-500/[0.08] text-console-text',
  }
  return (
    <div className={cx('rounded-lg border px-4 py-3 text-sm leading-relaxed', tones[tone])}>
      {title && <div className="mb-0.5 font-semibold">{title}</div>}
      {children}
    </div>
  )
}

export function Tag({ children, tone = 'neutre' }: { children: ReactNode; tone?: 'neutre' | 'accent' | 'ok' | 'warn' }) {
  const tones = {
    neutre: 'border-console-line bg-console-bg text-console-mute',
    accent: 'border-console-accent/30 bg-console-accentSoft text-console-accent',
    ok: 'border-jade-500/30 bg-jade-500/10 text-jade-600',
    warn: 'border-rust-500/30 bg-rust-500/10 text-rust-600',
  }
  return (
    <span className={cx('inline-flex items-center rounded border px-1.5 py-0.5 text-2xs font-medium', tones[tone])}>
      {children}
    </span>
  )
}

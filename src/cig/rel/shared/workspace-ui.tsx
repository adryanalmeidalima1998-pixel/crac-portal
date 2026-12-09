// @ts-nocheck
// Trazido do CIG (Guarani) e adaptado à plataforma: marca do ambiente e APIs por cliente.
'use client'
import { useEffect, useRef, useId } from 'react'
import { X, AlertCircle, Search } from 'lucide-react'
export const GFC = 'var(--cig-accent)'
export function Workspace({ children, maxWidth = 1420 }) {
  return (
    <div className="workspace">
      <div className="mx-auto" style={{ maxWidth }}>
        {children}
      </div>
    </div>
  )
}
export function WorkspaceHeader({
  eyebrow = 'Scouting e análise de mercado',
  title,
  description,
  actions,
}) {
  return (
    <header className="mb-6 flex flex-col justify-between gap-4 border-b border-slate-200 pb-6 xl:flex-row xl:items-end">
      <div className="max-w-2xl">
        <p className="mb-2 text-xs font-medium tracking-wide text-[var(--cig-accent)]">
          {eyebrow}
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
        {description && (
          <p className="mt-2 text-sm leading-6 text-slate-500">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  )
}
export function Button({
  children,
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}) {
  const tone =
    variant === 'primary'
      ? 'border-[var(--cig-accent)] bg-[var(--cig-accent)] text-white hover:bg-[var(--cig-accent-dark)]'
      : variant === 'danger'
        ? 'border-slate-200 bg-white text-red-700 hover:bg-red-50'
        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
  return (
    <button
      type={type}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-md border px-3.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-40 ${tone} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}
export function Panel({ title, detail, action, children, className = '' }) {
  return (
    <section
      className={`rounded-md border border-slate-200 bg-white ${className}`}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {detail && (
              <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
            )}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
export function Field({ label, required, hint, children }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1.5 block text-xs font-medium text-slate-600">
        {label}
        {required && ' *'}
      </span>
      {children}
      {hint && (
        <span className="mt-1 block text-xs leading-5 text-slate-500">
          {hint}
        </span>
      )}
    </label>
  )
}
export const inputClass =
  'min-h-10 w-full min-w-0 rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[var(--cig-accent)]'
export const textareaClass = `${inputClass} min-h-24 resize-y py-2.5 leading-6`
export function TextField({
  label,
  value = '',
  onChange,
  maxLength,
  required,
  rows = 3,
  hint,
}) {
  return (
    <Field label={label} required={required} hint={hint}>
      <textarea
        className={textareaClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={maxLength}
        rows={rows}
      />
      {maxLength && (
        <span className="mt-1 block text-right text-[11px] text-slate-400">
          {value.length}/{maxLength}
        </span>
      )}
    </Field>
  )
}
export function Select({ label, value, onChange, options, all, ...props }) {
  return (
    <Field label={label}>
      <select
        className={inputClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        {...props}
      >
        {all !== undefined && <option value="">{all}</option>}
        {options.map((o) => (
          <option
            key={typeof o === 'string' ? o : o.value}
            value={typeof o === 'string' ? o : o.value}
          >
            {typeof o === 'string' ? o : o.label}
          </option>
        ))}
      </select>
    </Field>
  )
}
export function SearchInput({
  value,
  onChange,
  placeholder = 'Buscar por nome ou clube',
}) {
  return (
    <label className="relative block min-w-48 flex-1">
      <span className="sr-only">Buscar</span>
      <Search size={16} className="absolute left-3 top-3 text-slate-400" />
      <input
        type="search"
        className={`${inputClass} pl-9`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
    </label>
  )
}
export function Badge({ children, tone = 'neutral' }) {
  return (
    <span
      className={`inline-flex rounded px-2 py-1 text-xs font-medium ${tone === 'green' ? 'bg-emerald-50 text-emerald-800' : tone === 'amber' ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-600'}`}
    >
      {children}
    </span>
  )
}
export function Empty({ icon: Icon, title, description, action }) {
  return (
    <div className="px-6 py-14 text-center">
      {Icon && <Icon size={30} className="mx-auto text-slate-300" />}
      <h3 className="mt-4 text-base font-semibold text-slate-800">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-500">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
export function ErrorNotice({ message, onRetry }) {
  return message ? (
    <div
      role="alert"
      className="mb-4 flex flex-wrap items-center gap-3 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
    >
      <AlertCircle size={18} />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          Tentar novamente
        </Button>
      )}
    </div>
  ) : null
}
export function Loading() {
  return (
    <div role="status" className="py-16 text-center text-sm text-slate-500">
      Carregando registros…
    </div>
  )
}
export function Tabs({ value, onChange, items }) {
  return (
    <nav
      aria-label="Seções"
      className="mb-5 flex gap-5 overflow-x-auto border-b border-slate-200"
    >
      {items.map((i) => (
        <button
          key={i.value}
          type="button"
          aria-label={i.label}
          aria-current={value === i.value ? 'page' : undefined}
          onClick={() => onChange(i.value)}
          className={`whitespace-nowrap border-b-2 pb-3 text-sm ${value === i.value ? 'border-[var(--cig-accent)] font-semibold text-[var(--cig-accent)]' : 'border-transparent text-slate-500'}`}
        >
          {i.label}
          {i.count !== undefined && (
            <span className="ml-2 text-xs text-slate-400">{i.count}</span>
          )}
        </button>
      ))}
    </nav>
  )
}
export function Modal({
  title,
  description,
  onClose,
  children,
  width = 'max-w-3xl',
}) {
  const ref = useRef(null),
    titleId = useId(),
    closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const previous = document.activeElement,
      overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    ref.current?.focus()
    const key = (e) => {
      if (e.key === 'Escape') closeRef.current()
      if (e.key === 'Tab') {
        const list = Array.from(
          ref.current?.querySelectorAll(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]',
          ) || [],
        ).filter((el) => el.getClientRects().length)
        if (!list.length) {
          e.preventDefault()
          return
        }
        const first = list[0],
          last = list.at(-1)
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', key)
      previous?.focus()
    }
  }, [])
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/40 p-3 md:p-6">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`max-h-[94dvh] w-full ${width} overflow-y-auto rounded-lg bg-white shadow-xl`}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-slate-900">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-slate-500">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-500"
            aria-label="Fechar"
          >
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

'use client'
// Peças visuais comuns das páginas (padrão do sistema: fundo claro, cards brancos, azul do CRAC).
import Link from 'next/link'
import Icon from './Icon'

export function Page({ children, wide = false, className = '' }) {
  return <div className={`gfc-page mx-auto w-full ${wide ? 'max-w-[1600px]' : 'max-w-[1400px]'} space-y-6 px-4 py-6 md:px-8 md:py-8 ${className}`}>{children}</div>
}

/** Cabeçalho da página: título, linha de apoio opcional e ações à direita. */
export function PageHeader({ title, subtitle, actions, children }) {
  return (
    <div className="gfc-page-heading space-y-4">
      <div className="gfc-page-heading-row flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[32px] font-bold leading-[1.05] text-[#0A1912] md:text-[36px]">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-[var(--gfc-text-2)]">{subtitle}</p>}
        </div>
        {actions && <div className="gfc-page-actions flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  )
}

export function Card({ title, action, children, className = '', bodyClassName = 'p-5', onClick }) {
  return (
    <section onClick={onClick}
      className={`rounded-xl border border-[var(--gfc-border)] bg-white shadow-[var(--shadow-box)] ${onClick ? 'cursor-pointer transition-all hover:border-green-200 hover:shadow-[var(--shadow-hover)]' : ''} ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-[var(--gfc-border)] px-5 py-3.5">
          <h2 className="text-[15px] font-semibold text-[#0A1912]">{title}</h2>
          {action}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  )
}

const TONES = {
  green: 'bg-green-50 text-green-700',
  red: 'bg-red-50 text-red-700',
  amber: 'bg-amber-50 text-amber-700',
  blue: 'bg-sky-50 text-sky-700',
  slate: 'bg-[#EEF2EF] text-[#41524A]',
}

export function Stat({ icon, label, value, unit, hint, tone = 'green' }) {
  return (
    <div className="gfc-stat flex items-center gap-4 rounded-xl border border-[var(--gfc-border)] bg-white px-5 py-4 shadow-[var(--shadow-box)]">
      {icon && (
        <span className={`grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl ${TONES[tone] || TONES.green}`}>
          <Icon name={icon} size={21} />
        </span>
      )}
      <div className="min-w-0">
        <p className="text-[12px] font-medium text-[var(--gfc-text-2)]">{label}</p>
        <p className="mt-0.5 text-[26px] font-bold leading-none tracking-[-0.02em] tabular-nums text-[#0A1912]">
          {value}{unit && <span className="ml-1 text-sm font-medium text-[var(--gfc-text-2)]">{unit}</span>}
        </p>
        {hint && <p className="mt-1 truncate text-[11px] text-[var(--gfc-text-2)]">{hint}</p>}
      </div>
    </div>
  )
}

export function Badge({ children, tone = 'slate' }) {
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${TONES[tone] || TONES.slate}`}>{children}</span>
}

/** Abas em controle segmentado. items: [{ id, label, count? }] */
export function Tabs({ items, value, onChange, className = '' }) {
  return (
    <div className={`gfc-tabs gfc-scroll-x flex max-w-full gap-1 overflow-x-auto rounded-xl border border-[var(--gfc-border)] bg-white p-1 shadow-[var(--shadow-box)] ${className}`}>
      {items.map(item => {
        const active = item.id === value
        return (
          <button key={item.id} type="button" aria-pressed={active} onClick={() => onChange(item.id)}
            className={`flex flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors
              ${active ? 'bg-[#0A1912] text-white' : 'text-[#41524A] hover:bg-[#EEF2EF] hover:text-[#0A1912]'}`}>
            {item.label}
            {item.count !== undefined && (
              <span className={`rounded-md px-1.5 text-[11px] tabular-nums ${active ? 'bg-white/15 text-white' : 'bg-[#EEF2EF] text-[#5B6B62]'}`}>{item.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function Button({ children, icon, variant = 'primary', href, className = '', ...props }) {
  const styles = {
    primary: 'bg-green-600 text-white hover:bg-green-700 border border-green-600',
    ghost: 'border border-[var(--gfc-border)] bg-white text-[#15211B] hover:border-green-300 hover:text-green-700',
    danger: 'border border-red-200 bg-white text-red-700 hover:bg-red-50',
  }
  const cls = `inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-[13px] font-semibold shadow-[var(--shadow-box)] transition-colors active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`
  const content = <>{icon && <Icon name={icon} size={16} />}{children}</>
  if (href) return <Link href={href} className={cls}>{content}</Link>
  return <button type="button" className={cls} {...props}>{content}</button>
}

export function EmptyState({ icon = 'alerta', title, children }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#CBD6CF] bg-white px-6 py-14 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-xl bg-[#EEF2EF] text-[#5B6B62]"><Icon name={icon} size={22} /></span>
      {title && <p className="mt-4 text-[15px] font-semibold text-[#0A1912]">{title}</p>}
      {children && <div className="mt-1 max-w-md text-sm text-[var(--gfc-text-2)]">{children}</div>}
    </div>
  )
}

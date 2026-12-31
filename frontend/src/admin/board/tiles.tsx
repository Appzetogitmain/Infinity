import type { ReactNode } from 'react'
import { ArrowRight, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

/** The boxes of a dashboard with a white and a dark look. Every module may use them. */

export function Tile({ title, note, action, className = '', children }: {
  title: string
  note?: string
  action?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section className={`flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {note && <p className="mt-0.5 text-xs text-slate-500">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

export const pill = 'h-8 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-900 outline-none focus:border-slate-500'

/** A small choice beside a heading. */
export function PillSelect<T extends string>({ label, value, onChange, options }: {
  label: string
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)} className={pill}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

export const More = ({ to, children }: { to: string; children: ReactNode }) => (
  <Link to={to} className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline">
    {children} <ArrowRight className="size-3.5" />
  </Link>
)

/** A small green or red note beside a main number. */
export const Chip = ({ isBad, children }: { isBad?: boolean; children: ReactNode }) => (
  <span className={`rounded-md px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${isBad ? 'bg-rose-50 text-rose-700' : 'bg-emerald-50 text-emerald-700'}`}>{children}</span>
)

/** One of the three main numbers at the top. */
export function Headline({ title, value, icon: Icon, ink, chip, onClick }: {
  title: string
  value: string
  icon: LucideIcon
  /** The colour of the icon. */
  ink: string
  chip?: ReactNode
  onClick: () => void
}) {
  return (
    <button type="button" onClick={onClick} className="flex min-w-0 flex-1 basis-60 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left hover:border-slate-300">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-slate-50">
        <Icon className="size-5" style={{ color: ink }} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-slate-800">{title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-2xl font-bold text-slate-900">{value}</span>
          {chip}
        </span>
      </span>
    </button>
  )
}

/** One of the three small numbers inside the sales box, ringed in its colour. */
export const Mini = ({ label, value, icon: Icon, ink }: { label: string; value: string; icon: LucideIcon; ink: string }) => (
  <div className="flex min-w-0 flex-1 basis-36 items-center gap-2.5 rounded-xl border p-3" style={{ borderColor: `${ink}66`, background: `linear-gradient(90deg, ${ink}1f, transparent 70%)` }}>
    <Icon className="size-5 shrink-0" style={{ color: ink }} />
    <span className="min-w-0">
      <span className="block text-[11px] leading-tight text-slate-500">{label}</span>
      <span className="block truncate text-base font-semibold text-slate-900">{value}</span>
    </span>
  </div>
)

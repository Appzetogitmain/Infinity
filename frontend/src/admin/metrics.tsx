import type { ReactNode } from 'react'
import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'

/** The coloured boxes of a module's dashboard. Every module may use them. */

/** The wash over the box, and the icon in it. Written out in full, because Tailwind only finds whole class names. */
const colours = {
  emerald: ['bg-emerald-200/40', 'text-emerald-600'],
  indigo: ['bg-indigo-200/40', 'text-indigo-600'],
  blue: ['bg-blue-200/40', 'text-blue-600'],
  purple: ['bg-purple-200/40', 'text-purple-600'],
  orange: ['bg-orange-200/40', 'text-orange-600'],
  cyan: ['bg-cyan-200/40', 'text-cyan-600'],
  amber: ['bg-amber-200/40', 'text-amber-600'],
  red: ['bg-red-200/40', 'text-red-600'],
  yellow: ['bg-yellow-200/40', 'text-yellow-600'],
  pink: ['bg-pink-200/40', 'text-pink-600'],
} as const

export type Metric = {
  title: string
  value: string | number
  helper: string
  icon: LucideIcon
  colour: keyof typeof colours
  /** The page it opens, from the top of the admin panel. */
  to: string
}

export function MetricBox({ title, value, helper, icon: Icon, colour, to, onPick }: Metric & { onPick?: () => void }) {
  const [wash, ink] = colours[colour]
  const look =
    'group relative block overflow-hidden rounded-xl border border-neutral-200 bg-white p-4 shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl active:scale-[0.98]'
  const inside = (
    <>
      <span className={`absolute inset-0 opacity-40 transition-opacity duration-300 group-hover:opacity-60 ${wash}`} />
      <span className="relative flex items-center justify-between gap-2">
        <span className="min-w-0 flex-1">
          <span className="mb-1 block truncate text-[10px] font-bold tracking-[0.18em] text-neutral-600 uppercase" title={title}>
            {title}
          </span>
          <span className="mb-1 block text-xl leading-tight font-bold text-neutral-900">{typeof value === 'number' ? value.toLocaleString('en-IN') : value}</span>
          <span className="line-clamp-1 text-[10px] font-medium text-neutral-600" title={helper}>
            {helper}
          </span>
        </span>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/90 shadow-sm ring-1 ring-neutral-200 transition duration-300 group-hover:scale-110 group-hover:rotate-6 group-hover:shadow-md">
          <Icon className={`size-5 ${ink}`} />
        </span>
      </span>
      <ArrowUpRight className="absolute right-2 bottom-2 size-3 translate-x-2 text-neutral-400 opacity-0 transition duration-300 group-hover:translate-x-0 group-hover:opacity-100" />
    </>
  )
  return onPick ? (
    <button type="button" onClick={onPick} className={`${look} w-full text-left`}>
      {inside}
    </button>
  ) : (
    <Link to={to} className={look}>
      {inside}
    </Link>
  )
}

/**
 * A heading with its boxes. `className` gives the number of columns on wide screens, `filters` stand beside the heading.
 * With `onPick`, a box does not open its page: the dashboard shows what is behind the number itself.
 */
export const MetricGrid = ({
  title,
  note,
  metrics,
  className,
  filters,
  onPick,
}: {
  title: string
  note: string
  metrics: Metric[]
  className: string
  filters?: ReactNode
  onPick?: (metric: Metric) => void
}) => (
  <section className="space-y-3">
    <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div>
        <h2 className="text-sm font-semibold tracking-wide text-neutral-500 uppercase">{title}</h2>
        <p className="text-xs text-neutral-500">{note}</p>
      </div>
      {filters}
    </div>
    <div className={`grid gap-4 sm:grid-cols-2 ${className}`}>
      {metrics.map((metric) => (
        <MetricBox key={metric.title} {...metric} onPick={onPick && (() => onPick(metric))} />
      ))}
    </div>
  </section>
)

export type OrderState = { label: string; value: number; color: string; to: string }

/** How many orders are in each state, one line each, with its first two letters in its colour. */
export const OrderStates = ({ states, note }: { states: OrderState[]; note: string }) => (
  <div className="grid gap-3">
    {states.map(({ label, value, color, to }) => (
      <Link key={label} to={to} className="group flex items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-3 hover:bg-neutral-100">
        <span className="flex items-center gap-3">
          <span
            aria-hidden
            className="flex size-9 items-center justify-center rounded-lg text-sm font-semibold transition-transform group-hover:scale-110"
            style={{ background: `${color}1A`, color }}
          >
            {label.slice(0, 2).toUpperCase()}
          </span>
          <span>
            <span className="block text-sm text-neutral-900">{label}</span>
            <span className="block text-xs text-neutral-500">{note}</span>
          </span>
        </span>
        <span className="text-sm font-semibold text-neutral-900">{value.toLocaleString('en-IN')}</span>
      </Link>
    ))}
  </div>
)

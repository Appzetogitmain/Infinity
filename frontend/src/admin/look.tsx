import { useEffect, useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Download, LoaderCircle, Plus, Search, Upload, X, type LucideIcon } from 'lucide-react'
import { ApiRequestError } from '@shared/contracts/http'
import { adminSession, photoUrl } from '../shell/session'

/** The look of the module admin pages: white cards, a grey table head, blue main buttons. Every module may use it. */

/* ---------- Class names ---------- */

export const card = 'rounded-2xl border border-slate-200 bg-white shadow-sm'
export const control =
  'h-11 rounded-xl border border-slate-300 bg-white px-4 text-sm font-normal text-slate-900 outline-none focus:border-slate-900 disabled:bg-slate-50 disabled:text-slate-400'
/** A small filter that stands beside a heading. */
export const smallControl =
  'h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 outline-none focus:border-slate-900'
/** A field that fills its line in a window or a form. */
export const box =
  'w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-normal text-slate-900 outline-none focus:border-slate-900 disabled:bg-slate-50 disabled:text-slate-400'
export const button =
  'inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50'
export const plainButton =
  'inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50'
export const smallButton =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50'
/** A small coloured button in a table row: add the colour, such as `${rowButton} bg-emerald-600`. */
export const rowButton = 'rounded-lg px-3 py-1.5 text-xs font-semibold text-white shadow-sm disabled:opacity-50'

export const tones = {
  green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  red: 'border-rose-200 bg-rose-50 text-rose-700',
  amber: 'border-amber-200 bg-amber-50 text-amber-700',
  blue: 'border-sky-200 bg-sky-50 text-sky-700',
  violet: 'border-violet-200 bg-violet-50 text-violet-700',
  grey: 'border-slate-200 bg-slate-100 text-slate-700',
}
export type Tone = keyof typeof tones

/* ---------- Changes ---------- */

/** Runs one change at a time and keeps its error for the page to show. */
export function useAction() {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  async function run(action: () => Promise<unknown>) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
      return true
    } catch (reason) {
      const fields = reason instanceof ApiRequestError ? Object.entries(reason.fieldErrors ?? {}) : []
      setError(fields.map(([name, message]) => `${name}: ${message}`).join(' ') || (reason as Error).message)
      return false
    } finally {
      setBusy(false)
    }
  }
  return { run, busy, error }
}

export const ActionError = ({ error }: { error?: string }) =>
  error ? (
    <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
      {error}
    </p>
  ) : null

/* ---------- Above a table ---------- */

/** The white card above a table: what the page is for on the left, search and buttons on the right. */
export const Toolbar = ({ note, children }: { note?: ReactNode; children?: ReactNode }) => (
  <div className={`${card} flex flex-wrap items-center justify-between gap-4 p-6`}>
    {note && <div className="max-w-md text-sm text-slate-500">{note}</div>}
    <div className="flex flex-wrap items-center gap-3">{children}</div>
  </div>
)

export function SearchBox({ value, onChange, label = 'Search' }: { value: string; onChange: (value: string) => void; label?: string }) {
  return (
    <label className="relative min-w-55">
      <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
      <input aria-label={label} placeholder={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${control} w-full pl-10`} />
    </label>
  )
}

/** The round switch between lists, such as All and Pending. */
export function PillTabs<T extends string>({
  value,
  onChange,
  tabs,
}: {
  value: T
  onChange: (value: T) => void
  tabs: { value: T; label: string; count?: number }[]
}) {
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-3xl border border-slate-200 bg-white p-1">
      {tabs.map((tab) => (
        <button
          key={tab.value}
          type="button"
          aria-pressed={tab.value === value}
          onClick={() => onChange(tab.value)}
          className={`rounded-full px-3 py-2 text-xs font-semibold ${tab.value === value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
        >
          {tab.label}
          {tab.count ? ` (${tab.count.toLocaleString('en-IN')})` : ''}
        </button>
      ))}
    </div>
  )
}

export const ExportButton = ({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) => (
  <button type="button" disabled={disabled} onClick={onClick} className={plainButton}>
    <Download className="size-4" /> Export
  </button>
)
export const AddButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className={button}>
    <Plus className="size-4" /> {label}
  </button>
)

/* ---------- Tables ---------- */

export type Head = string | { label: string; className?: string }

/** A table in a white card. `children` are its rows: use <tr> with <Cell>. */
export function TableCard({
  columns,
  isEmpty = false,
  empty = 'Nothing here yet',
  emptyNote,
  footer,
  children,
}: {
  columns: Head[]
  isEmpty?: boolean
  empty?: string
  emptyNote?: string
  footer?: ReactNode
  children: ReactNode
}) {
  return (
    <div className={`${card} overflow-hidden`}>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50">
            <tr>
              {columns.map((column) => {
                const { label, className = '' } = typeof column === 'string' ? { label: column } : column
                return (
                  <th key={label} className={`px-4 py-4 text-[11px] font-bold tracking-wider whitespace-nowrap text-slate-600 uppercase ${className}`}>
                    {label}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">{children}</tbody>
        </table>
        {/* Inside the scroller, so the scrollbar of a wide table is under this text and not above it. */}
        {isEmpty && (
          <div className="sticky left-0 px-6 py-20 text-center">
            <p className="text-lg font-semibold text-slate-700">{empty}</p>
            {emptyNote && <p className="mt-1 text-sm text-slate-500">{emptyNote}</p>}
          </div>
        )}
      </div>
      {footer}
    </div>
  )
}

export const Cell = ({ className = '', children }: { className?: string; children?: ReactNode }) => (
  <td className={`px-4 py-4 text-sm text-slate-700 ${className}`}>{children}</td>
)

/** Splits rows that are already loaded into pages. Put `pager` in the `footer` of the table. */
export function usePager<T>(rows: T[], size = 20) {
  const [wanted, setPage] = useState(0)
  const last = Math.max(0, Math.ceil(rows.length / size) - 1)
  // A search can leave fewer pages than the one that was open.
  const page = Math.min(wanted, last)
  const start = page * size
  const arrow = 'rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40'
  const pager = rows.length > size && (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
      <span>
        {start + 1} to {Math.min(start + size, rows.length)} of {rows.length.toLocaleString('en-IN')}
      </span>
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)} className={arrow}>
          <ChevronLeft className="size-4" />
        </button>
        <span className="font-medium text-slate-700">
          {page + 1} / {last + 1}
        </span>
        <button type="button" aria-label="Next page" disabled={page === last} onClick={() => setPage(page + 1)} className={arrow}>
          <ChevronRight className="size-4" />
        </button>
      </div>
    </div>
  )
  return { shown: rows.slice(start, start + size), start, pager }
}

export const Pill = ({ tone = 'grey', children }: { tone?: Tone; children: ReactNode }) => (
  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>
)

/** An on and off switch. `label` says what it switches, for screen readers. */
export function Switch({ on, label, disabled, onChange }: { on: boolean; label: string; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full disabled:opacity-60 ${on ? 'bg-blue-600' : 'bg-slate-300'}`}
    >
      <span className={`inline-block size-4 rounded-full bg-white transition-transform ${on ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  )
}

/** A button that is only an icon, for the end of a row. */
export function IconButton({
  icon: Icon,
  label,
  tone = 'blue',
  disabled,
  onClick,
}: {
  icon: LucideIcon
  label: string
  tone?: 'blue' | 'red' | 'grey'
  disabled?: boolean
  onClick: () => void
}) {
  const colour = { blue: 'text-blue-600 hover:bg-blue-50', red: 'text-rose-600 hover:bg-rose-50', grey: 'text-slate-600 hover:bg-slate-100' }[tone]
  return (
    <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className={`rounded-lg p-2 disabled:opacity-40 ${colour}`}>
      <Icon className="size-4" />
    </button>
  )
}

/** A stored photo, or the first letter of the name when there is none. */
export const Thumb = ({ src, name, className = 'size-11' }: { src: string; name: string; className?: string }) => (
  <div className={`shrink-0 overflow-hidden rounded-2xl bg-slate-100 ${className}`}>
    {src ? (
      <img src={photoUrl(src)} alt="" className="size-full object-cover" />
    ) : (
      <div className="flex size-full items-center justify-center text-sm font-bold text-slate-500">{name.slice(0, 1).toUpperCase()}</div>
    )}
  </div>
)

/* ---------- Number cards ---------- */

export type Stat = { label: string; value: string | number | undefined; note?: string; icon?: LucideIcon; tone?: Tone }

export function StatCards({ stats }: { stats: Stat[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {stats.map(({ label, value, note, icon: Icon, tone = 'blue' }) => (
        <div key={label} className={`${card} flex items-start justify-between gap-3 p-5`}>
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{typeof value === 'number' ? value.toLocaleString('en-IN') : (value ?? '—')}</p>
            {(note || value === undefined) && <p className="mt-1 text-xs text-slate-500">{note ?? 'Not available yet'}</p>}
          </div>
          {Icon && (
            <span className={`rounded-xl border p-2.5 ${tones[tone]}`}>
              <Icon className="size-5" />
            </span>
          )}
        </div>
      ))}
    </div>
  )
}

/* ---------- Forms and windows ---------- */

export function Field({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-slate-700">
      {label}
      {children}
      {note && <span className="text-xs font-normal text-slate-500">{note}</span>}
    </label>
  )
}

/** A white card with a heading, for a group of settings. */
export function Panel({ title, note, action, children }: { title: string; note?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className={`${card} p-6`}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          {note && <p className="mt-1 text-sm text-slate-500">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/**
 * A window over the page. Escape and a click outside close it.
 * With `onSubmit` it is a form: it closes by itself only when you close it, so the error stays readable.
 */
export function Window({
  title,
  note,
  onClose,
  onSubmit,
  submit = 'Save',
  isBlocked = false,
  wide = false,
  overPage = false,
  children,
}: {
  title: string
  note?: string
  onClose: () => void
  onSubmit?: () => void
  submit?: string
  /** Turns the main button off, while saving or when something is missing. */
  isBlocked?: boolean
  wide?: boolean
  /** Centres the window on the page beside the sidebar, not on the whole screen. A wide one is then a little narrower. */
  overPage?: boolean
  children: ReactNode
}) {
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 ${overPage ? 'lg:pl-[calc(var(--sidebar,0px)+1.5rem)]' : ''}`}>
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative flex max-h-[calc(100vh-32px)] w-full flex-col overflow-hidden rounded-2xl bg-white shadow-xl ${!wide ? 'max-w-lg' : overPage ? 'max-w-3xl' : 'max-w-4xl'}`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">{title}</h2>
            {note && <p className="text-xs text-slate-500">{note}</p>}
          </div>
          <button type="button" aria-label="Close" onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100">
            <X className="size-5 text-slate-500" />
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit?.()
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5 text-sm">{children}</div>
          {onSubmit && (
            <div className="flex gap-3 border-t border-slate-200 px-6 py-4">
              <button type="button" onClick={onClose} className={`${plainButton} flex-1`}>
                Cancel
              </button>
              <button type="submit" disabled={isBlocked} className={`${button} flex-1`}>
                {submit}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  )
}

/** Chooses a picture from this computer. It is sent to the server at once, and `onChange` gets the path to save. */
export function ImageField({
  label,
  folder,
  value,
  onChange,
  note = 'JPG, PNG or WebP, up to 5 MB.',
  wide = false,
  upload = (file) => adminSession.upload(file, folder),
}: {
  label: string
  /** What the picture is for, such as "food/banners". */
  folder: string
  value: string
  onChange: (path: string) => void
  note?: string
  wide?: boolean
  /** Sends the picture and gives its path. Only a page outside the admin panel needs its own. */
  upload?: (file: File) => Promise<string>
}) {
  const { run, busy, error } = useAction()
  return (
    <div className="space-y-3 text-sm font-medium text-slate-700">
      <p>{label}</p>
      {value && <img src={photoUrl(value)} alt="" className={`rounded-2xl border border-slate-300 object-cover ${wide ? 'h-32 w-full' : 'size-32'}`} />}
      <div className="flex items-center gap-3">
        <label className="relative inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 focus-within:border-slate-900">
          <Upload className="size-4" /> {value ? 'Change Image' : 'Upload Image'}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void run(async () => onChange(await upload(file)))
            }}
          />
        </label>
        {busy && <LoaderCircle className="size-5 animate-spin text-blue-600" />}
        {value && !busy && (
          <button type="button" onClick={() => onChange('')} className="text-xs font-normal text-slate-500 underline">
            Remove
          </button>
        )}
      </div>
      <p className="text-xs font-normal text-slate-500">{note}</p>
      <ActionError error={error} />
    </div>
  )
}

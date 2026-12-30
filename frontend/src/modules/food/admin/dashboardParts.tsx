import type { ReactNode } from 'react'

/** Small pieces that the dashboard and its windows share. */

/** Names with a bar each, the longest for the highest value. `figure` is what stands at the end of the line. With `onPick`, a line can be chosen. */
export function BarList({ rows, color, lead = color, picked, onPick }: {
  rows: { id: string; name: string; value: number; note?: string; figure: string }[]
  color: string
  /** Another colour for the first line, which is the best one. */
  lead?: string
  picked?: string
  onPick?: (id: string) => void
}) {
  const highest = Math.max(1, ...rows.map((row) => row.value))
  return (
    <ul className="space-y-3.5">
      {rows.map((row, i) => (
        <li key={row.id}>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
            {onPick ? (
              <button type="button" aria-pressed={row.id === picked} onClick={() => onPick(row.id)} className={`truncate text-left hover:underline ${row.id === picked ? 'font-semibold text-slate-900' : 'text-slate-800'}`}>
                {row.name}
              </button>
            ) : (
              <span className="truncate text-slate-800">{row.name}</span>
            )}
            <span className="shrink-0 text-xs text-slate-500">
              {row.note && `${row.note} · `}
              <span className="text-sm font-semibold text-slate-900">{row.figure}</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100">
            <div className="h-2 rounded-full" style={{ width: `${(Math.max(0, row.value) / highest) * 100}%`, background: i ? color : lead }} />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** A sum written out, line by line. The last line is the answer. */
export const Sum = ({ lines, format }: { lines: [label: string, paise: number][]; format: (paise: number) => string }) => (
  <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200">
    {lines.map(([label, paise], i) => (
      <div key={label} className={`flex justify-between gap-3 px-4 py-3 text-sm ${i === lines.length - 1 ? 'bg-slate-50 font-semibold text-slate-900' : 'text-slate-600'}`}>
        <dt>{label}</dt>
        <dd>{format(paise)}</dd>
      </div>
    ))}
  </dl>
)

export const Nothing = ({ children }: { children: ReactNode }) => (
  <p className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-200 px-4 text-center text-sm text-slate-400">{children}</p>
)

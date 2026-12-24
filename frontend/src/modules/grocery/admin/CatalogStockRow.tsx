import { useCallback } from 'react'
import { History } from 'lucide-react'
import { LOW_STOCK } from '@shared/contracts/grocery/partner'
import { stockHistorySchema, stockState, type StockRow, type StockState } from '@shared/contracts/grocery/stock'
import { Cell, Pill, smallButton, Thumb, Window, type Tone } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dateTime, Note } from './parts'

/** What was typed in a row. A part that was not touched is left out. */
export type Draft = { stock?: string; low?: string }

const states: Record<StockState, [label: string, tone: Tone]> = {
  in: ['In stock', 'green'],
  low: ['Low', 'amber'],
  out: ['Out of stock', 'red'],
  untracked: ['Not tracked', 'grey'],
}

export function StockRowLine({
  row,
  draft,
  isChanged,
  isChosen,
  busy,
  onChoose,
  onDraft,
  onSave,
  onUndo,
  onAdd,
  onHistory,
}: {
  row: StockRow
  draft?: Draft
  isChanged: boolean
  isChosen: boolean
  busy: boolean
  onChoose: () => void
  onDraft: (part: Draft) => void
  onSave: () => void
  onUndo: () => void
  onAdd: () => void
  onHistory: () => void
}) {
  const name = `${row.productName} ${row.packLabel}`
  const state = stockState(row.stock, row.lowStockAt)
  const input = (label: string, field: keyof Draft, now: number | null, placeholder: string) => (
    <input
      type="number"
      min={0}
      max={100_000}
      step={1}
      aria-label={`${label} ${name}`}
      placeholder={placeholder}
      disabled={busy}
      value={draft?.[field] ?? now ?? ''}
      onChange={(e) => onDraft({ [field]: e.target.value })}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onSave()
        if (e.key === 'Escape') onUndo()
      }}
      className="w-24 rounded-md border border-slate-300 px-2 py-1 text-sm focus:border-slate-900 focus:outline-none"
    />
  )
  return (
    <tr className={isChanged ? 'bg-amber-50/60' : state === 'out' ? 'bg-rose-50/40' : ''}>
      <Cell>
        <input type="checkbox" aria-label={`Select ${name}`} checked={isChosen} onChange={onChoose} />
      </Cell>
      <Cell>
        <div className="flex items-center gap-3">
          <Thumb src={row.image} name={row.productName} className="size-9" />
          <div>
            <p className="font-medium text-slate-900">{row.productName}</p>
            <p className="text-xs text-slate-500">
              {row.storeName} · {row.categoryName}
              {!row.isAvailable && ' · switched off'}
            </p>
          </div>
        </div>
      </Cell>
      <Cell>{row.packLabel}</Cell>
      <Cell className="font-mono text-xs">{row.sku || '—'}</Cell>
      <Cell>
        <div className="flex items-center gap-1.5">
          {input('Stock for', 'stock', row.stock, 'No limit')}
          <button type="button" title="Add 10" disabled={busy} onClick={onAdd} className={smallButton}>
            +10
          </button>
        </div>
      </Cell>
      <Cell>{input('Low-stock level for', 'low', row.lowStockAt, String(LOW_STOCK))}</Cell>
      <Cell>
        <Pill tone={states[state][1]}>{states[state][0]}</Pill>
      </Cell>
      <Cell>
        <div className="flex items-center justify-end gap-2">
          {isChanged && (
            <>
              <button type="button" disabled={busy} onClick={onSave} className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60">
                Save
              </button>
              <button type="button" onClick={onUndo} className="text-xs text-slate-500 hover:underline">
                Undo
              </button>
            </>
          )}
          <button type="button" onClick={onHistory} className={`${smallButton} inline-flex items-center gap-1`}>
            <History className="size-3.5" /> History
          </button>
        </div>
      </Cell>
    </tr>
  )
}

const reasons = {
  sale: 'Sold',
  cancel: 'Order cancelled',
  manual: 'Edited',
  bulk: 'Bulk edit',
  sheet: 'Sheet upload',
  form: 'Product form',
  seller: 'Changed by the seller',
  untracked: 'Stopped tracking',
}

export function StockHistory({ row, onClose }: { row: StockRow; onClose: () => void }) {
  const fetchHistory = useCallback(() => api(`/stock/${row.packId}/history`, stockHistorySchema), [row.packId])
  return (
    <Window title={row.productName} note={`${row.packLabel} · the newest stock changes`} onClose={onClose}>
      <LoadState {...useLoad(fetchHistory)}>
        {(entries) =>
          entries.length ? (
            <ul className="divide-y divide-slate-100">
              {entries.map(({ id, at, delta, after, reason, by }) => (
                <li key={id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium text-slate-900">{reasons[reason]}</p>
                    <p className="text-xs text-slate-500">{[dateTime(at), by].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div className="text-right">
                    <p className={`font-semibold ${delta > 0 ? 'text-emerald-700' : delta < 0 ? 'text-rose-700' : 'text-slate-500'}`}>{delta > 0 ? `+${delta}` : delta}</p>
                    {after !== null && <p className="text-xs text-slate-500">{after} left</p>}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <Note>No changes yet. Orders, and changes made from now on, are shown here.</Note>
          )
        }
      </LoadState>
    </Window>
  )
}

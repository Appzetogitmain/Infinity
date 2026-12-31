import { LoadState } from '../../../shell/Page'
import { ink, SmoothArea } from '../../../admin/board/charts'
import { pill, PillSelect, Tile } from '../../../admin/board/tiles'
import type { useProfit } from './dashboardData'
import { monthName } from '../../../admin/board/columns'
import { rupees } from './parts'
import { indianDay } from './reportParts'
import { shortRupees } from './boardPanels'

/** "2026-12-24" → "24 Dec 2026", "2026-12" → "December 2026" */
const nameOf = (key: string) =>
  new Date(`${key.length === 7 ? `${key}-01` : key}T00:00:00`).toLocaleDateString(
    'en-IN',
    key.length === 7 ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short', year: 'numeric' }
  )

/** What the platform earned or lost, on a chosen day or in a chosen month. */
export function ProfitPanel({ profit, className }: { profit: ReturnType<typeof useProfit>; className: string }) {
  const { by, setBy, day, setDay, state } = profit
  const chosen = by === 'day' ? day : day.slice(0, 7)
  return (
    <Tile
      title="Profit and loss"
      note="Delivered orders. Server, staff and payment costs are not counted."
      className={className}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <PillSelect label="Profit by" value={by} onChange={setBy} options={[{ value: 'day', label: 'Daily' }, { value: 'month', label: 'Monthly' }]} />
          {by === 'day' ? (
            <input type="date" aria-label="Day" value={day} max={indianDay()} onChange={(e) => e.target.value && setDay(e.target.value)} className={pill} />
          ) : (
            <input type="month" aria-label="Month" value={chosen} max={indianDay().slice(0, 7)} onChange={(e) => e.target.value && setDay(`${e.target.value}-01`)} className={pill} />
          )}
        </div>
      }
    >
      <LoadState {...state}>
        {({ rows }) => {
          const picked = rows.findIndex((row) => row.key === chosen)
          const row = rows[picked]
          const sum = rows.reduce((all, one) => all + one.profitPaise, 0)
          const isLoss = (row?.profitPaise ?? 0) < 0
          return (
            <div className={state.isUpdating ? 'opacity-60' : ''}>
              <p className="mb-2 text-xs text-slate-500">
                Whole {by === 'day' ? 'month' : 'year'}:{' '}
                <span className={`font-semibold ${sum < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  {sum < 0 ? 'loss' : 'profit'} {rupees(Math.abs(sum))}
                </span>
                . Click the line to pick a {by === 'day' ? 'day' : 'month'}.
              </p>
              <SmoothArea
                labels={rows.map(({ key }) => (by === 'day' ? String(Number(key.slice(8))) : monthName(Number(key.slice(5)))))}
                names={rows.map(({ key }) => nameOf(key))}
                values={rows.map((one) => one.profitPaise)}
                name={(value) => (value < 0 ? 'Loss' : 'Profit')}
                color={ink.green}
                loss
                picked={picked}
                onPick={(i) => setDay(by === 'day' ? rows[i]!.key : `${rows[i]!.key}-01`)}
                format={shortRupees}
                exact={rupees}
                height={230}
              />
              {row && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-slate-500">
                      {isLoss ? 'Loss' : 'Profit'} {by === 'day' ? 'on' : 'in'} {nameOf(row.key)} · {row.orders.toLocaleString('en-IN')} orders
                    </span>
                    <span className={`text-lg font-bold ${isLoss ? 'text-rose-600' : 'text-emerald-600'}`}>{rupees(Math.abs(row.profitPaise))}</span>
                  </p>
                  <dl className="mt-1 space-y-1 text-[11px] text-slate-500">
                    {(
                      [
                        ['Customers paid', row.salesPaise],
                        ["Restaurants' share", -row.restaurantPaise],
                        ["Partners' pay", -row.riderPaise],
                        ['GST on platform fee', -row.gstPaise],
                      ] as const
                    ).map(([label, paise]) => (
                      <div key={label} className="flex justify-between gap-2">
                        <dt>{label}</dt>
                        <dd className="font-medium text-slate-800">
                          {paise < 0 ? '−' : ''}
                          {rupees(Math.abs(paise))}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </div>
          )
        }}
      </LoadState>
    </Tile>
  )
}

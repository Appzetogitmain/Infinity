import { useCallback, useState } from 'react'
import { Banknote, HandCoins, Wallet } from 'lucide-react'
import { reconciliationSchema } from '@shared/contracts/food'
import { Cell, control, Panel, StatCards, TableCard, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, Note, rupees } from './parts'
import { ExportMenu, indianDay, ListTitle, oneDay } from './reportParts'

/** What was delivered, collected and paid. A captain's cash and pay are recorded in Global > Captain Wallet. */

/* ---------- Reconciliation ---------- */

const dayColumns = [
  'Day', 'Orders', 'Cash Collected', 'Trip Pay', 'Handed In', 'Paid to Partners', 'More with Partners', 'Earned by Restaurants',
  'Paid to Restaurants', "Platform's Share",
]

export function CashReconciliationPage() {
  const [today] = useState(() => indianDay())
  const [from, setFrom] = useState(() => indianDay(6))
  const [to, setTo] = useState(today)
  // Days picked the wrong way round are still a range.
  const [first, last] = from <= to ? [from, to] : [to, from]
  const fetchSummary = useCallback(() => api(`/payouts/reconciliation?from=${first}&to=${last}`, reconciliationSchema), [first, last])
  const state = useLoad(fetchSummary)
  const { shown, pager } = usePager(state.data?.days ?? [], 31)
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <input type="date" aria-label="From" value={from} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} className={control} />
        <input type="date" aria-label="Until" value={to} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className={control} />
      </div>
      <LoadState {...state}>
        {({ totals, days, atEnd, ...range }) => (
          <div className="space-y-6">
            <Panel title="In these days" note={`${oneDay(range.from)} – ${oneDay(range.to)}, by the day an order was delivered or a payment was recorded`}>
              <StatCards
                stats={[
                  { label: 'Orders delivered', value: totals.orders },
                  { label: 'Cash collected by partners', value: rupees(totals.cashPaise) },
                  { label: 'Trip pay kept by partners', value: rupees(totals.tripPayPaise) },
                  { label: 'Cash handed in', value: rupees(totals.handedInPaise) },
                  { label: 'Paid to partners', value: rupees(totals.paidToDriversPaise) },
                  { label: 'Earned by restaurants', value: rupees(totals.restaurantPaise) },
                  { label: 'Paid to restaurants', value: rupees(totals.paidToRestaurantsPaise) },
                  { label: "Platform's share", value: rupees(totals.platformPaise) },
                ]}
              />
            </Panel>
            <Panel title={`When ${oneDay(range.to)} ended`} note="Counted from the very first order, not only these days">
              <StatCards
                stats={[
                  { label: 'Cash still with partners', value: rupees(atEnd.withDriversPaise), icon: Wallet, tone: 'amber' },
                  { label: 'Trip pay due to partners', value: rupees(atEnd.dueToDriversPaise), icon: HandCoins, tone: 'violet' },
                  { label: 'Due to restaurants', value: rupees(atEnd.dueToRestaurantsPaise), icon: Banknote },
                ]}
              />
            </Panel>
            <ListTitle title="Day by day" total={days.length}>
              <ExportMenu
                title="Cash Reconciliation"
                columns={dayColumns}
                disabled={!days.length}
                load={() =>
                  days.map((row) => [
                    row.day, row.orders,
                    ...[
                      row.cashPaise, row.tripPayPaise, row.handedInPaise, row.paidToDriversPaise, row.heldChangePaise, row.restaurantPaise,
                      row.paidToRestaurantsPaise, row.platformPaise,
                    ].map((paise) => paise / 100),
                  ])
                }
              />
            </ListTitle>
            <TableCard columns={dayColumns} isEmpty={!days.length} empty="Nothing happened in these days" emptyNote="No order was delivered and no payment was recorded." footer={pager}>
              {shown.map((row) => (
                <tr key={row.day} className="hover:bg-slate-50/80">
                  <Cell className="font-medium whitespace-nowrap">{oneDay(row.day)}</Cell>
                  <Cell>{row.orders}</Cell>
                  <Cell>{rupees(row.cashPaise)}</Cell>
                  <Cell>{rupees(row.tripPayPaise)}</Cell>
                  <Cell>{rupees(row.handedInPaise)}</Cell>
                  <Cell>{rupees(row.paidToDriversPaise)}</Cell>
                  <Cell className={row.heldChangePaise > 0 ? 'text-amber-700' : ''}>{rupees(row.heldChangePaise)}</Cell>
                  <Cell>{rupees(row.restaurantPaise)}</Cell>
                  <Cell>{rupees(row.paidToRestaurantsPaise)}</Cell>
                  <Cell>{rupees(row.platformPaise)}</Cell>
                </tr>
              ))}
            </TableCard>
            <Note>
              Cash a captain hands in is now recorded in Global &gt; Captain Wallet, so it is not in this report.
            </Note>
            <Note>
              “More with partners” is cash collected − trip pay − handed in + paid to partners: how much more of our cash partners held after that
              day. Below zero means they handed in more than they collected that day.
            </Note>
          </div>
        )}
      </LoadState>
    </>
  )
}

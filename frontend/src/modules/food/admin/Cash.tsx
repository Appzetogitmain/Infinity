import { useCallback, useState, type FormEvent } from 'react'
import { Banknote, HandCoins, Undo2, Wallet } from 'lucide-react'
import { driverBalancesSchema, payoutSchema, reconciliationSchema, type DriverBalance, type PayoutDto } from '@shared/contracts/food'
import { EXPORT_ROWS, payoutEntriesSchema } from '@shared/contracts/food/finance'
import { ActionError, box, button, Cell, control, Field, IconButton, Panel, SearchBox, StatCards, TableCard, useAction, usePager } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { canTakeBack, EntryStatus, MethodOptions, methodNames, TakeBackWindow } from './Movement'
import { api, dateTime, Note, rupees, toPaise, Two } from './parts'
import { ExportMenu, Fresh, indianDay, ListTitle, oneDay, PAGE_ROWS, Pages, useAnswer, usePage, usePeriod, useSearch, withQuery } from './reportParts'

/** Cash that delivery partners collect from customers and hand in to the platform. */

/* ---------- Cash collection ---------- */

const fetchDrivers = () => api('/payouts/drivers', driverBalancesSchema)
const noDeposit = { partner: '', amount: '', method: 'cash', reference: '' }

/** A partner hands cash in: the admin picks the partner and writes the amount down. */
function DepositForm({ partners, onSaved }: { partners: DriverBalance[]; onSaved: () => Promise<unknown> }) {
  const { run, busy, error } = useAction()
  const [form, setForm] = useState(noDeposit)
  const set = (change: Partial<typeof noDeposit>) => setForm((now) => ({ ...now, ...change }))
  const chosen = partners.find((row) => row.id === form.partner)
  const paise = toPaise(form.amount)
  const problem = !form.amount
    ? ''
    : !(paise > 0)
      ? 'Enter an amount above zero.'
      : chosen && paise > chosen.owesPaise
        ? `The partner holds only ${rupees(chosen.owesPaise)}.`
        : ''

  function save(event: FormEvent) {
    event.preventDefault()
    if (!chosen) return
    void run(async () => {
      const body = {
        party: 'driver', partyId: chosen.id, direction: 'collect', amountPaise: paise, method: form.method, reference: form.reference.trim(),
      }
      await api('/payouts', payoutSchema, { method: 'POST', body })
      setForm(noDeposit)
      await onSaved()
    })
  }

  return (
    <Panel title="Record cash deposit" note="A delivery partner hands cash in: pick the partner and write down the amount. It is taken off their cash in hand.">
      <form onSubmit={save} className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Field label="Delivery partner (holding cash)">
            <select required value={form.partner} disabled={busy} onChange={(e) => set({ partner: e.target.value })} className={box}>
              <option value="">{partners.length ? 'Select a partner' : 'No partner holds cash'}</option>
              {partners.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name || row.phone} ({rupees(row.owesPaise)})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Amount (₹)">
            <input type="number" required min={0.01} step={0.01} placeholder="0.00" value={form.amount} disabled={busy} onChange={(e) => set({ amount: e.target.value })} className={box} />
            {problem && <span className="text-xs font-normal text-rose-600">{problem}</span>}
          </Field>
          <Field label="Method">
            <select value={form.method} disabled={busy} onChange={(e) => set({ method: e.target.value })} className={box}>
              <MethodOptions />
            </select>
          </Field>
          <Field label="Reference (optional)">
            <input maxLength={80} placeholder="Receipt or transaction no." value={form.reference} disabled={busy} onChange={(e) => set({ reference: e.target.value })} className={box} />
          </Field>
        </div>
        <button type="submit" disabled={busy || !chosen || !form.amount || !!problem} className={button}>
          {busy ? 'Recording…' : 'Record deposit'}
        </button>
        <ActionError error={error} />
      </form>
    </Panel>
  )
}

const depositColumns = ['#', 'Date', 'Delivery Partner', 'Phone', 'Amount', 'Method', 'Reference', 'Status']

export function CashCollectionPage() {
  const balances = useLoad(fetchDrivers)
  const { days, picker } = usePeriod()
  const { query, setQuery, settled } = useSearch()
  const filters = { party: 'driver', direction: 'collect', ...days, search: settled }
  const [page, setPage] = usePage(JSON.stringify(filters))
  const deposits = useAnswer(withQuery('/payout-entries', { ...filters, page, limit: PAGE_ROWS }), payoutEntriesSchema)
  const [wrong, setWrong] = useState<PayoutDto>()
  const changed = () => {
    deposits.reload()
    return balances.reload()
  }
  const load = async () =>
    (await api(withQuery('/payout-entries', { ...filters, limit: EXPORT_ROWS }), payoutEntriesSchema)).rows.map((row, index) => [
      index + 1, dateTime(row.createdAt), row.partyName, row.partyPhone, row.amountPaise / 100, methodNames[row.method], row.reference,
      row.reversesId ? 'Correction' : row.isReversed ? 'Taken back' : 'Completed',
    ])

  return (
    <>
      <LoadState {...balances}>
        {({ rows, totals }) => (
          <div className="space-y-6">
            <StatCards
              stats={[
                { label: 'Cash with partners now', value: rupees(totals.owesPaise), icon: Wallet, tone: 'amber' },
                { label: 'Collected from customers', value: rupees(totals.cashPaise), icon: Banknote },
                { label: 'Trip pay kept by partners', value: rupees(totals.tripPayPaise), icon: HandCoins, tone: 'violet' },
                { label: 'Handed in', value: rupees(totals.handedInPaise), icon: Banknote, tone: 'green' },
              ]}
            />
            <DepositForm partners={rows.filter((row) => row.owesPaise > 0)} onSaved={changed} />
          </div>
        )}
      </LoadState>
      <LoadState {...deposits}>
        {({ rows, total, totalPaise }) => (
          <Fresh isLoading={deposits.isLoading}>
            <ListTitle title="Transactions" total={total}>
              {picker}
              <SearchBox value={query} onChange={setQuery} label="Search by name, phone or reference" />
              <ExportMenu title="Cash Deposits" columns={depositColumns} disabled={!total} load={load} />
            </ListTitle>
            <TableCard
              columns={[...depositColumns, 'Action']}
              isEmpty={!rows.length}
              empty={settled ? 'No match' : 'No transactions'}
              emptyNote={settled ? `Nothing matches “${settled}”. Try another name or phone.` : 'No cash deposit has been recorded in this period.'}
              footer={
                <>
                  {total > 0 && (
                    <p className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
                      <strong className="text-slate-900">{rupees(totalPaise)}</strong> handed in, less what was taken back
                    </p>
                  )}
                  <Pages page={page} total={total} onPage={setPage} />
                </>
              }
            >
              {rows.map((row, index) => (
                <tr key={row.id} className="hover:bg-slate-50/80">
                  <Cell>{(page - 1) * PAGE_ROWS + index + 1}</Cell>
                  <Cell className="whitespace-nowrap">{dateTime(row.createdAt)}</Cell>
                  <Cell className="font-medium">{row.partyName || '—'}</Cell>
                  <Cell>{row.partyPhone || '—'}</Cell>
                  <Cell className={`font-medium ${row.isReversed ? 'text-slate-400 line-through' : ''}`}>{rupees(row.amountPaise)}</Cell>
                  <Cell>{methodNames[row.method]}</Cell>
                  <Cell>
                    <Two top={row.reference || '—'} bottom={row.note} />
                  </Cell>
                  <Cell>
                    <EntryStatus row={row} />
                  </Cell>
                  <Cell>{canTakeBack(row) && <IconButton icon={Undo2} tone="red" label="Take this entry back" onClick={() => setWrong(row)} />}</Cell>
                </tr>
              ))}
            </TableCard>
          </Fresh>
        )}
      </LoadState>
      {wrong && <TakeBackWindow row={wrong} onSaved={() => void changed()} onClose={() => setWrong(undefined)} />}
    </>
  )
}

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
              “More with partners” is cash collected − trip pay − handed in + paid to partners: how much more of our cash partners held after that
              day. Below zero means they handed in more than they collected that day.
            </Note>
          </div>
        )}
      </LoadState>
    </>
  )
}

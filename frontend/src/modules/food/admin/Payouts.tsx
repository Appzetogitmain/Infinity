import { useCallback, useState, type FormEvent } from 'react'
import { z } from 'zod'
import {
  driverBalancesSchema, payoutMethods, payoutSchema, reconciliationSchema, restaurantBalancesSchema,
  type PayoutDirection, type PayoutDto, type PayoutParty,
} from '@shared/contracts/food'
import { EmptyState, Section } from '../../../admin/ui'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import {
  ActionError, api, Badge, button, Cards, control, DataTable, dateTime, Field, inForm, Note, rupees, smallButton, toPaise, Two,
  useAction,
} from './parts'

/* Money is never moved by the app. An admin pays or takes the cash outside it and writes down here what happened. */

const ledgerSchema = z.array(payoutSchema)
const LEDGER_ROWS = 200
const methodNames: Record<(typeof payoutMethods)[number], string> = { cash: 'Cash', bank: 'Bank transfer', upi: 'UPI' }
const oneDay = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'medium' })

/** The restaurant or partner the admin opened, and what can be recorded for it. */
type Chosen = {
  party: PayoutParty
  id: string
  name: string
  direction: PayoutDirection
  /** What is due to it, or the cash it holds. More needs "allow more" and a note. */
  limitPaise: number
}

const kind = (row: PayoutDto) => (row.reversesId ? 'Taken back' : row.direction === 'pay_out' ? 'Payout' : 'Cash handed in')

/** The form to record one payment, and every entry of this party below it. */
function Movement({ chosen, onChanged, onClose }: { chosen: Chosen; onChanged: () => Promise<unknown>; onClose: () => void }) {
  const { party, id, name, direction, limitPaise } = chosen
  const paying = direction === 'pay_out'
  const fetchLedger = useCallback(() => api(`/payouts?party=${party}&partyId=${id}&limit=${LEDGER_ROWS}`, ledgerSchema), [party, id])
  const ledger = useLoad(fetchLedger)
  const { run, busy, error } = useAction()
  const [force, setForce] = useState(false)
  const changed = () => Promise.all([ledger.reload(), onChanged()])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const text = (field: string) => String(data.get(field) ?? '').trim()
    const saved = await run(async () => {
      const body = {
        party,
        partyId: id,
        direction,
        amountPaise: toPaise(text('amount')),
        method: text('method'),
        reference: text('reference'),
        note: text('note'),
        periodFrom: text('periodFrom') || null,
        periodTo: text('periodTo') || null,
        force,
      }
      await api('/payouts', payoutSchema, { method: 'POST', body })
      await changed()
    })
    if (saved) {
      form.reset()
      setForce(false)
    }
  }

  function takeBack(row: PayoutDto) {
    const note = window.prompt(`Why is this entry of ${rupees(row.amountPaise)} wrong? It stays in the list, with a new entry that takes it back.`)
    if (!note?.trim()) return
    void run(async () => {
      await api(`/payouts/${row.id}/reverse`, payoutSchema, { method: 'POST', body: { note: note.trim() } })
      await changed()
    })
  }

  return (
    <Section
      title={`${paying ? 'Record a payout to' : 'Collect cash from'} ${name}`}
      note={
        paying
          ? `${rupees(limitPaise)} is due. Pay it outside the app, then write it down here.`
          : `They hold ${rupees(limitPaise)} of our cash. Write down what they hand in.`
      }
    >
      {/* A new balance gives a new form, so the amount always starts at what is left. */}
      <form key={limitPaise} onSubmit={(e) => void submit(e)} className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Amount (₹)">
          <input name="amount" type="number" required min={0.01} step={0.01} defaultValue={limitPaise > 0 ? inForm(limitPaise) : ''} className={control} />
        </Field>
        <Field label={paying ? 'Paid by' : 'Received as'}>
          <select name="method" defaultValue={paying ? 'bank' : 'cash'} className={control}>
            {payoutMethods.map((method) => (
              <option key={method} value={method}>
                {methodNames[method]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reference">
          <input name="reference" maxLength={80} placeholder="Bank or UPI number" className={control} />
        </Field>
        <Field label={force ? 'Note (needed)' : 'Note'}>
          <input name="note" maxLength={300} required={force} minLength={force ? 3 : undefined} className={control} />
        </Field>
        {paying && (
          <>
            <Field label="For the days from">
              <input name="periodFrom" type="date" className={control} />
            </Field>
            <Field label="Until">
              <input name="periodTo" type="date" className={control} />
            </Field>
          </>
        )}
        <label className="flex h-10 items-center gap-2 text-sm">
          <input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> Allow more than {rupees(limitPaise)}
        </label>
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={button}>
            {paying ? 'Record payout' : 'Collect cash'}
          </button>
          <button type="button" className={smallButton} onClick={onClose}>
            Close
          </button>
        </div>
      </form>
      <ActionError error={error} />
      <LoadState {...ledger}>
        {(rows) =>
          rows.length ? (
            <>
              <DataTable
                columns={['Date', 'Entry', 'Amount', 'Method', 'Reference', 'For the days', 'Note', 'Recorded by', 'Action']}
                rows={rows.map((row) => ({
                  key: row.id,
                  search: `${kind(row)} ${row.reference} ${row.note} ${row.createdByName}`,
                  cells: [
                    dateTime(row.createdAt),
                    <div className="flex items-center gap-2">
                      {kind(row)}
                      {row.isReversed && <Badge value="taken_back" />}
                    </div>,
                    <span className={row.isReversed ? 'text-neutral-400 line-through' : ''}>{rupees(row.amountPaise)}</span>,
                    methodNames[row.method],
                    row.reference || '—',
                    row.periodFrom && row.periodTo ? `${oneDay(row.periodFrom)} – ${oneDay(row.periodTo)}` : '—',
                    row.note || '—',
                    row.createdByName || '—',
                    !row.reversesId && !row.isReversed && (
                      <button type="button" disabled={busy} className={smallButton} onClick={() => takeBack(row)}>
                        Take back
                      </button>
                    ),
                  ],
                }))}
              />
              {rows.length === LEDGER_ROWS && <Note>Only the newest {LEDGER_ROWS} entries are shown.</Note>}
            </>
          ) : (
            <EmptyState title="Nothing recorded yet" note={`Payments to and from ${name} will be listed here.`} />
          )
        }
      </LoadState>
    </Section>
  )
}

const open = 'bg-neutral-900 text-white hover:bg-neutral-900'

/* ---------- Restaurants ---------- */

const fetchRestaurants = () => api('/payouts/restaurants', restaurantBalancesSchema)

export function RestaurantSettlementsPage() {
  const state = useLoad(fetchRestaurants)
  const [openId, setOpenId] = useState<string>()
  return (
    <LoadState {...state}>
      {({ rows, totals }) => {
        const shop = rows.find((row) => row.id === openId)
        return (
          <>
            <Cards
              cards={[
                ['Earned by restaurants', rupees(totals.earnedPaise)],
                ['Paid out', rupees(totals.paidPaise)],
                ['Still due', rupees(totals.duePaise)],
              ]}
            />
            {shop && (
              <Movement
                key={shop.id}
                chosen={{ party: 'restaurant', id: shop.id, name: shop.name, direction: 'pay_out', limitPaise: shop.duePaise }}
                onChanged={state.reload}
                onClose={() => setOpenId(undefined)}
              />
            )}
            {rows.length ? (
              <DataTable
                columns={['Restaurant', 'Delivered orders', 'Earned', 'Paid', 'Due', 'Action']}
                rows={rows.map((row) => ({
                  key: row.id,
                  search: `${row.name} ${row.phone}`,
                  cells: [
                    <Two top={row.name} bottom={row.phone} />,
                    row.orders,
                    rupees(row.earnedPaise),
                    rupees(row.paidPaise),
                    <Two top={rupees(row.duePaise)} bottom={row.overpaidPaise ? `Paid ${rupees(row.overpaidPaise)} too much` : undefined} />,
                    <button
                      type="button"
                      aria-pressed={row.id === openId}
                      className={`${smallButton} ${row.id === openId ? open : ''}`}
                      onClick={() => {
                        setOpenId(row.id)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                    >
                      Record payout
                    </button>,
                  ],
                }))}
              />
            ) : (
              <EmptyState title="Nothing to settle yet" note="A restaurant is listed here after its first delivered order." />
            )}
            <Note>Earned is the restaurant's share of its delivered orders: food, GST and its own packaging, less commission.</Note>
          </>
        )
      }}
    </LoadState>
  )
}

/* ---------- Delivery partners ---------- */

const fetchDrivers = () => api('/payouts/drivers', driverBalancesSchema)

/** The same partners seen two ways: the trip pay still due to them, or our cash still in their hands. */
function Partners({ direction }: { direction: PayoutDirection }) {
  const state = useLoad(fetchDrivers)
  const [openId, setOpenId] = useState<string>()
  const paying = direction === 'pay_out'
  return (
    <LoadState {...state}>
      {({ rows, totals }) => {
        const partner = rows.find((row) => row.id === openId)
        return (
          <>
            <Cards
              cards={
                paying
                  ? [
                      ['Trip pay earned', rupees(totals.tripPayPaise)],
                      ['Paid out', rupees(totals.paidPaise)],
                      ['Still due to partners', rupees(totals.duePaise)],
                    ]
                  : [
                      ['Cash collected', rupees(totals.cashPaise)],
                      ['Trip pay earned', rupees(totals.tripPayPaise)],
                      ['Handed in', rupees(totals.handedInPaise)],
                      ['Cash with partners now', rupees(totals.owesPaise)],
                    ]
              }
            />
            {partner && (
              <Movement
                key={partner.id}
                chosen={{
                  party: 'driver',
                  id: partner.id,
                  name: partner.name || partner.phone,
                  direction,
                  limitPaise: paying ? partner.duePaise : partner.owesPaise,
                }}
                onChanged={state.reload}
                onClose={() => setOpenId(undefined)}
              />
            )}
            {rows.length ? (
              <DataTable
                columns={
                  paying
                    ? ['Partner', 'Deliveries', 'Trip pay earned', 'Cash collected', 'Handed in', 'Paid out', 'Due to partner', 'Action']
                    : ['Partner', 'Deliveries', 'Cash collected', 'Trip pay', 'Handed in', 'Paid out', 'Cash in hand', 'Action']
                }
                rows={rows.map((row) => ({
                  key: row.id,
                  search: `${row.name} ${row.phone}`,
                  cells: [
                    <Two top={row.name || '—'} bottom={row.phone} />,
                    row.deliveries,
                    ...(paying
                      ? [rupees(row.tripPayPaise), rupees(row.cashPaise)]
                      : [rupees(row.cashPaise), rupees(row.tripPayPaise)]),
                    rupees(row.handedInPaise),
                    rupees(row.paidPaise),
                    paying ? (
                      <Two top={rupees(row.duePaise)} bottom={row.owesPaise ? `Holds ${rupees(row.owesPaise)} of our cash` : undefined} />
                    ) : (
                      <Two top={rupees(row.owesPaise)} bottom={row.duePaise ? `We owe them ${rupees(row.duePaise)}` : undefined} />
                    ),
                    <button
                      type="button"
                      aria-pressed={row.id === openId}
                      className={`${smallButton} ${row.id === openId ? open : ''}`}
                      onClick={() => {
                        setOpenId(row.id)
                        window.scrollTo({ top: 0, behavior: 'smooth' })
                      }}
                    >
                      {paying ? 'Record payout' : 'Collect cash'}
                    </button>,
                  ],
                }))}
              />
            ) : (
              <EmptyState title="Nothing to settle yet" note="A delivery partner is listed here after their first delivered order." />
            )}
            <Note>
              A partner takes the customer's cash and keeps the trip pay, with the tip, out of it. So cash in hand is cash
              collected − trip pay − handed in + paid out. Trip pay is due only when the cash did not cover it.
            </Note>
          </>
        )
      }}
    </LoadState>
  )
}

export const DriverSettlementsPage = () => <Partners direction="pay_out" />
export const CashCollectionPage = () => <Partners direction="collect" />

/* ---------- Reconciliation ---------- */

/** The books are kept in Indian time, whatever the clock of this computer says. */
const indianDay = (daysAgo = 0) => new Date(Date.now() + 5.5 * 3_600_000 - daysAgo * 86_400_000).toISOString().slice(0, 10)

export function CashReconciliationPage() {
  const [today] = useState(() => indianDay())
  const [from, setFrom] = useState(() => indianDay(6))
  const [to, setTo] = useState(today)
  // Days picked the wrong way round are still a range.
  const [first, last] = from <= to ? [from, to] : [to, from]
  const fetchSummary = useCallback(() => api(`/payouts/reconciliation?from=${first}&to=${last}`, reconciliationSchema), [first, last])
  const state = useLoad(fetchSummary)
  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <Field label="From">
          <input type="date" required value={from} max={today} onChange={(e) => e.target.value && setFrom(e.target.value)} className={control} />
        </Field>
        <Field label="Until">
          <input type="date" required value={to} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className={control} />
        </Field>
      </div>
      <LoadState {...state}>
        {({ totals, days, atEnd, ...shown }) => (
          <>
            <Section title="In these days" note={`${oneDay(shown.from)} – ${oneDay(shown.to)}, by the day an order was delivered or a payment was recorded`}>
              <Cards
                cards={[
                  ['Orders delivered', totals.orders],
                  ['Cash collected by partners', rupees(totals.cashPaise)],
                  ['Trip pay kept by partners', rupees(totals.tripPayPaise)],
                  ['Cash handed in', rupees(totals.handedInPaise)],
                  ['Paid to partners', rupees(totals.paidToDriversPaise)],
                  ['Earned by restaurants', rupees(totals.restaurantPaise)],
                  ['Paid to restaurants', rupees(totals.paidToRestaurantsPaise)],
                  ["Platform's share", rupees(totals.platformPaise)],
                ]}
              />
            </Section>
            <Section title={`When ${oneDay(shown.to)} ended`} note="Counted from the very first order, not only these days">
              <Cards
                cards={[
                  ['Cash still with partners', rupees(atEnd.withDriversPaise)],
                  ['Trip pay due to partners', rupees(atEnd.dueToDriversPaise)],
                  ['Due to restaurants', rupees(atEnd.dueToRestaurantsPaise)],
                ]}
              />
            </Section>
            {days.length ? (
              <DataTable
                columns={[
                  'Day', 'Orders', 'Cash collected', 'Trip pay', 'Handed in', 'Paid to partners', 'More with partners',
                  'Earned by restaurants', 'Paid to restaurants', "Platform's share",
                ]}
                rows={days.map((row) => ({
                  key: row.day,
                  search: `${row.day} ${oneDay(row.day)}`,
                  cells: [
                    oneDay(row.day),
                    row.orders,
                    rupees(row.cashPaise),
                    rupees(row.tripPayPaise),
                    rupees(row.handedInPaise),
                    rupees(row.paidToDriversPaise),
                    rupees(row.heldChangePaise),
                    rupees(row.restaurantPaise),
                    rupees(row.paidToRestaurantsPaise),
                    rupees(row.platformPaise),
                  ],
                }))}
              />
            ) : (
              <EmptyState title="Nothing happened in these days" note="No order was delivered and no payment was recorded." />
            )}
            <Note>
              "More with partners" is cash collected − trip pay − handed in + paid to partners: how much more of our cash
              partners held after that day. Below zero means they handed in more than they collected that day.
            </Note>
          </>
        )}
      </LoadState>
    </>
  )
}

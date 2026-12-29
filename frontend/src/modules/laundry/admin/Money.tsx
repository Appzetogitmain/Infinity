import { useCallback, useState } from 'react'
import { z } from 'zod'
import { shopMoneySchema, type ShopMoney } from '@shared/contracts/laundry/admin'
import { earningsSchema } from '@shared/contracts/laundry/partner'
import { downloadCsv } from '../../../admin/exports'
import { inForm, rupees, toPaise } from '../../../admin/kit'
import { ActionError, box, button, Cell, control, ExportButton, Field, SearchBox, smallButton, TableCard, Toolbar, useAction, usePager, Window } from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { api, dayOf, when } from './api'

const moneySchema = z.array(shopMoneySchema)
const fetchMoney = () => api('/money', moneySchema)

/** What each shop is owed. The money is sent by bank or UPI first, and then written down here. */
export function PayoutsPage() {
  const state = useLoad(fetchMoney)
  return <LoadState {...state}>{(rows) => <List money={rows} onChanged={state.reload} />}</LoadState>
}

function List({ money, onChanged }: { money: ShopMoney[]; onChanged: () => Promise<void> }) {
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<ShopMoney>()
  const query = search.trim().toLowerCase()
  const rows = money.filter(({ shop }) => `${shop.name} ${shop.ownerName} ${shop.phone} ${shop.city}`.toLowerCase().includes(query))
  const { shown, pager } = usePager(rows)
  return (
    <>
      <div className="space-y-6">
        <Toolbar note="Due is after commission, without what the shop took itself. Money of a delivery waits until the time for complaints is over. Below zero, the shop owes Infinity.">
          <SearchBox label="Shop, owner, phone or city" value={search} onChange={setSearch} />
          <ExportButton disabled={!rows.length} onClick={() => downloadCsv('laundry-payouts', ['Shop', 'Owner', 'Phone', 'City', 'Earned', 'Commission', 'Paid', 'Due', 'Later'], rows.map((row) => [row.shop.name, row.shop.ownerName, row.shop.phone, row.shop.city, ...[row.earnedPaise, row.commissionPaise, row.paidPaise, row.duePaise, row.laterPaise].map((paise) => paise / 100)]))} />
        </Toolbar>
        <TableCard columns={['Shop', 'Owner', 'Earned', 'Commission', 'Paid', 'Due now', 'Later', 'Action']} isEmpty={!rows.length} empty="No shops yet" footer={pager}>
          {shown.map((row) => (
            <tr key={row.shop.id}>
              <Cell className="font-semibold text-slate-900">{row.shop.name}<br /><span className="text-xs font-normal text-slate-500">{row.shop.city}</span></Cell><Cell>{row.shop.ownerName}<br /><span className="text-xs text-slate-500">{row.shop.phone}</span></Cell>
              <Cell>{rupees(row.earnedPaise)}</Cell><Cell>{rupees(row.commissionPaise)}</Cell><Cell>{rupees(row.paidPaise)}</Cell><Cell className={`font-semibold ${row.duePaise < 0 ? 'text-rose-700' : 'text-slate-900'}`}>{rupees(row.duePaise)}</Cell><Cell>{rupees(row.laterPaise)}</Cell>
              <Cell><button type="button" className={smallButton} onClick={() => setOpen(row)}>{row.duePaise > 0 ? 'Pay' : 'View'}</button></Cell>
            </tr>
          ))}
        </TableCard>
      </div>
      {open && <PayWindow key={open.shop.id} money={open} onClose={() => setOpen(undefined)} onChanged={onChanged} />}
    </>
  )
}

const Line = ({ name, paise }: { name: string; paise: number }) => <div className="flex justify-between py-1"><span className="text-slate-500">{name}</span><span className="font-medium text-slate-900">{rupees(paise)}</span></div>
function PayWindow({ money, onClose, onChanged }: { money: ShopMoney; onClose: () => void; onChanged: () => Promise<void> }) {
  const state = useLoad(useCallback(() => api(`/money/${money.shop.id}`, earningsSchema), [money.shop.id]))
  const { run, busy, error } = useAction()
  const [amount, setAmount] = useState(money.duePaise > 0 ? inForm(money.duePaise) : '')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const save = () =>
    run(async () => {
      state.setData(await api(`/money/${money.shop.id}/payouts`, earningsSchema, { method: 'POST', body: { amountPaise: toPaise(amount), note: note.trim(), reference: reference.trim() } }))
      setReference('')
      setAmount('')
      await onChanged()
    })
  return (
    <Window title={money.shop.name} note={`${money.shop.ownerName}, ${money.shop.phone}`} onClose={onClose} wide>
      <LoadState {...state}>
        {(sums) => (
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <Line name="Services" paise={sums.servicePaise} /><Line name="Plans" paise={sums.plansPaise} /><Line name="Journeys of its own people" paise={sums.journeysPaise} /><Line name="Commission" paise={-sums.commissionPaise} /><Line name="Money back to customers" paise={-sums.refundsPaise} /><Line name="Taken by the shop itself" paise={-sums.offlinePaise} /><Line name="Paid before" paise={-sums.paidPaise} />
              <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900"><span>Due now</span><span>{rupees(sums.duePaise)}</span></div>
              <h3 className="mt-5 font-bold text-slate-900">Payouts</h3>
              {sums.payouts.length ? sums.payouts.map((one) => <p key={one.id} className="py-1 text-xs text-slate-600">{when(one.createdAt)}: {rupees(one.amountPaise)}, {one.reference}{one.note && `, ${one.note}`}</p>) : <p className="text-slate-500">None yet.</p>}
            </div>
            <div className="space-y-4">
              <p className="text-slate-600">Send the money by bank or UPI first. This only writes it down, and it cannot be changed later. If a transfer hangs, ask the bank before you send it again.</p>
              <Field label="Amount (₹)"><input type="number" min={0.01} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} className={box} /></Field>
              <Field label="Reference of the bank or UPI" note="Each reference is accepted once, so a payment is never written down twice."><input value={reference} maxLength={60} onChange={(e) => setReference(e.target.value)} className={box} /></Field>
              <Field label="Note"><input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} className={box} /></Field>
              <ActionError error={error} />
              <button type="button" disabled={busy || sums.duePaise <= 0 || !(Number(amount) > 0) || reference.trim().length < 3} className={button} onClick={() => void save()}>Write the payment down</button>
            </div>
          </div>
        )}
      </LoadState>
    </Window>
  )
}

const captainSchema = z.object({ cashPaise: z.number(), id: z.string(), journeys: z.number(), name: z.string(), payPaise: z.number(), phone: z.string() })
const DAY = 86_400_000
/** What captains earned with laundry, and the cash that they still have to hand in for it. */
export function CaptainsPage() {
  const [now] = useState(() => Date.now())
  const [from, setFrom] = useState(dayOf(now - 6 * DAY))
  const [to, setTo] = useState(dayOf(now))
  const path = `/captains?from=${from}&to=${to}`
  const state = useLoad(useCallback(() => api(path, z.array(captainSchema)), [path]))
  return (
    <div className="space-y-6">
      <Toolbar note="Finished journeys of these days. A captain keeps the pay out of the cash and hands in the rest. Laundry is not part of the balance on the captain pages.">
        <input type="date" aria-label="First day" max={to} value={from} onChange={(e) => e.target.value && setFrom(e.target.value)} className={control} /><input type="date" aria-label="Last day" min={from} value={to} onChange={(e) => e.target.value && setTo(e.target.value)} className={control} />
        {state.data && <ExportButton disabled={!state.data.length} onClick={() => downloadCsv(`laundry-captains-${from}-${to}`, ['Captain', 'Phone', 'Journeys', 'Pay', 'Cash taken', 'To hand in'], state.data!.map((one) => [one.name, one.phone, one.journeys, one.payPaise / 100, one.cashPaise / 100, (one.cashPaise - one.payPaise) / 100]))} />}
      </Toolbar>
      <LoadState {...state}>
        {(captains) => (
          <TableCard columns={['Captain', 'Journeys', 'Pay', 'Cash taken', 'Result']} isEmpty={!captains.length} empty="No journeys in these days">
            {captains.map((one) => <tr key={one.id}><Cell className="font-semibold text-slate-900">{one.name}<br /><span className="text-xs font-normal text-slate-500">{one.phone}</span></Cell><Cell>{one.journeys}</Cell><Cell>{rupees(one.payPaise)}</Cell><Cell>{rupees(one.cashPaise)}</Cell><Cell className="font-semibold">{one.cashPaise > one.payPaise ? `Hands in ${rupees(one.cashPaise - one.payPaise)}` : `Gets ${rupees(one.payPaise - one.cashPaise)}`}</Cell></tr>)}
          </TableCard>
        )}
      </LoadState>
    </div>
  )
}

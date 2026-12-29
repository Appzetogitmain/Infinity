import { useCallback, useState } from 'react'
import { Banknote, Store, Wallet } from 'lucide-react'
import { z } from 'zod'
import {
  adminWithdrawalSchema, sellerPaymentMethods, sellerSettlementSchema, type AdminWithdrawalDto, type SellerPayment, type SellerSettlement,
} from '@shared/contracts/grocery/withdrawals'
import {
  box, Cell, ExportButton, Pill, PillTabs, SearchBox, smallButton, StatCards, TableCard, Toolbar, usePager, Window,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, dateTime, downloadCsv, Field, inForm, Note, rupees, toPaise, Two, useAction } from './parts'

/* A seller is owed their share of delivered orders. An admin pays it outside the panel and writes it down here. */

const listSchema = z.array(sellerSettlementSchema)
const historySchema = z.array(adminWithdrawalSchema)
const fetchSellers = () => api('/settlements', listSchema)
const methodNames: Record<SellerPayment['method'], string> = { bank: 'Bank transfer', upi: 'UPI', cash: 'Cash' }

type Tab = 'all' | 'due' | 'settled'
type Open = { seller: SellerSettlement; what: 'pay' | 'history' }

export function SellerSettlementsPage() {
  const state = useLoad(fetchSellers)
  return <LoadState {...state}>{(rows) => <Settlements rows={rows} reload={state.reload} />}</LoadState>
}

function Settlements({ rows, reload }: { rows: SellerSettlement[]; reload: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Open>()
  const close = () => setOpen(undefined)

  const lists: Record<Tab, SellerSettlement[]> = {
    all: rows,
    due: rows.filter((row) => row.duePaise > 0),
    settled: rows.filter((row) => row.duePaise === 0),
  }
  const found = lists[tab].filter((row) => `${row.name} ${row.phone}`.toLowerCase().includes(query.trim().toLowerCase()))
  const { shown, pager } = usePager(found)
  const sum = (key: 'earnedPaise' | 'paidPaise' | 'duePaise') => rows.reduce((total, row) => total + row[key], 0)

  return (
    <div className="space-y-6">
      <StatCards
        stats={[
          { label: 'Earned by sellers', value: rupees(sum('earnedPaise')), icon: Store },
          { label: 'Paid out', value: rupees(sum('paidPaise')), icon: Banknote, tone: 'green' },
          { label: 'Still due', value: rupees(sum('duePaise')), note: `To ${lists.due.length} sellers`, icon: Wallet, tone: 'amber' },
        ]}
      />
      <PillTabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'all', label: 'All', count: lists.all.length },
          { value: 'due', label: 'Payment due', count: lists.due.length },
          { value: 'settled', label: 'Settled', count: lists.settled.length },
        ]}
      />
      <Toolbar note="Pay a seller outside the panel, then record it here. Requests from sellers are on the Withdrawal Requests page.">
        <SearchBox label="Search seller or phone" value={query} onChange={setQuery} />
        <ExportButton
          disabled={!found.length}
          onClick={() =>
            downloadCsv(
              'grocery-seller-settlements',
              ['Seller', 'Phone', 'Delivered orders', 'Earned', 'Cash they took', 'Paid', 'Due'],
              found.map((row) => [row.name, row.phone, row.orders, row.earnedPaise / 100, row.cashPaise / 100, row.paidPaise / 100, row.duePaise / 100])
            )
          }
        />
      </Toolbar>
      <TableCard
        columns={['Seller', 'Delivered Orders', 'Earned', 'Cash they took', 'Paid', 'Due', 'Action']}
        isEmpty={!found.length}
        empty="No sellers found"
        emptyNote="A seller is listed here after their first delivered order."
        footer={pager}
      >
        {shown.map((row) => (
          <tr key={row.id} className="hover:bg-slate-50/80">
            <Cell>
              <Two top={row.name} bottom={row.phone} />
            </Cell>
            <Cell>{row.orders.toLocaleString('en-IN')}</Cell>
            <Cell>{rupees(row.earnedPaise)}</Cell>
            <Cell>{rupees(row.cashPaise)}</Cell>
            <Cell>{rupees(row.paidPaise)}</Cell>
            <Cell>
              <Two top={rupees(row.duePaise)} bottom={row.waitingPaise ? `${rupees(row.waitingPaise)} asked for` : ''} />
            </Cell>
            <Cell className="whitespace-nowrap">
              <div className="flex gap-2">
                <button
                  type="button"
                  className={smallButton}
                  // A waiting request is answered first, so the same money is not paid twice.
                  disabled={!row.duePaise || row.waitingPaise > 0}
                  title={row.waitingPaise ? 'Answer the request in Withdrawal Requests first' : undefined}
                  onClick={() => setOpen({ seller: row, what: 'pay' })}
                >
                  Record payout
                </button>
                <button type="button" className={smallButton} onClick={() => setOpen({ seller: row, what: 'history' })}>
                  History
                </button>
              </div>
            </Cell>
          </tr>
        ))}
      </TableCard>
      <Note>
        Earned is the seller's share of delivered orders: the products less your commission. Cash they took is what they collected on orders they
        delivered themselves. Due is Earned less Cash they took and Paid.
      </Note>
      {open?.what === 'pay' && <PayWindow seller={open.seller} onSaved={reload} onClose={close} />}
      {open?.what === 'history' && <HistoryWindow seller={open.seller} onChanged={reload} onClose={close} />}
    </div>
  )
}

function PayWindow({ seller, onSaved, onClose }: { seller: SellerSettlement; onSaved: () => Promise<void>; onClose: () => void }) {
  const [amount, setAmount] = useState(inForm(seller.duePaise))
  const [method, setMethod] = useState<SellerPayment['method']>('bank')
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  // One id for this window, so a second try never writes the payment twice.
  const [id] = useState(() => crypto.randomUUID())
  const { run, busy, error } = useAction()
  const paise = toPaise(amount)
  const isTooMuch = paise > seller.duePaise

  const save = () =>
    void run(async () => {
      const body: SellerPayment = { id, amountPaise: paise, method, reference: reference.trim(), note: note.trim() }
      await api(`/settlements/${seller.id}`, z.null(), { method: 'POST', body })
      await onSaved()
      onClose()
    })

  return (
    <Window
      title={`Record a payout to ${seller.name}`}
      note={`${rupees(seller.duePaise)} is due. Pay it outside the panel first, then write it down here.`}
      submit="Record payout"
      isBlocked={busy || !(paise > 0) || isTooMuch}
      onSubmit={save}
      onClose={onClose}
    >
      <Field label="Amount (₹)">
        <input type="number" required min={0.01} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} className={box} />
      </Field>
      {isTooMuch && <p className="text-sm text-rose-700">Only {rupees(seller.duePaise)} is due to this seller.</p>}
      <Field label="Paid by">
        <select value={method} onChange={(e) => setMethod(e.target.value as SellerPayment['method'])} className={box}>
          {sellerPaymentMethods.map((value) => (
            <option key={value} value={value}>
              {methodNames[value]}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Reference (optional)">
        <input maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Bank or UPI number of the payment" className={box} />
      </Field>
      <Field label="Note (optional)">
        <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

function HistoryWindow({ seller, onChanged, onClose }: { seller: SellerSettlement; onChanged: () => Promise<void>; onClose: () => void }) {
  const fetchHistory = useCallback(() => api(`/settlements/${seller.id}`, historySchema), [seller.id])
  const state = useLoad(fetchHistory)
  const { run, busy, error } = useAction()

  const reverse = (row: AdminWithdrawalDto) => {
    const reason = window.prompt(`Take back ${rupees(row.amountPaise)}? Write why.`)?.trim()
    if (!reason) return
    void run(async () => {
      await api(`/seller-payments/${row.id}/reverse`, z.null(), { method: 'POST', body: { reason } })
      await state.reload()
      await onChanged()
    })
  }

  return (
    <Window wide title={`Payments to ${seller.name}`} onClose={onClose}>
      <ActionError error={error} />
      <LoadState {...state}>
        {(rows) => (
          <TableCard columns={['Date', 'Amount', 'Paid by', 'Status', 'Action']} isEmpty={!rows.length} empty="Nothing paid yet">
            {rows.map((row) => (
              <tr key={row.id}>
                <Cell>{row.paidAt ? dateTime(row.paidAt) : '—'}</Cell>
                <Cell className="font-semibold text-slate-900">{rupees(row.amountPaise)}</Cell>
                <Cell>
                  <Two top={row.payTo.method} bottom={row.reference} />
                </Cell>
                <Cell>
                  <Pill tone={row.status === 'paid' ? 'green' : 'red'}>{row.status === 'paid' ? 'Paid' : 'Taken back'}</Pill>
                  <p className="mt-1 max-w-xs text-xs text-slate-500">{row.rejectionReason || (row.isRecorded ? '' : 'Asked for by the seller')}</p>
                </Cell>
                <Cell>
                  {row.isRecorded && row.status === 'paid' && (
                    <button type="button" className={smallButton} disabled={busy} onClick={() => reverse(row)}>
                      Take back
                    </button>
                  )}
                </Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
    </Window>
  )
}

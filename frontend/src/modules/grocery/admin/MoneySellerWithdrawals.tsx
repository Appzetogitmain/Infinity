import { useState } from 'react'
import { Banknote, Check, Eye, X } from 'lucide-react'
import { z } from 'zod'
import {
  adminWithdrawalSchema, sellerWithdrawalSettingsSchema, type AdminWithdrawalDto, type SellerWithdrawalSettings, type WithdrawalStatus,
} from '@shared/contracts/grocery/withdrawals'
import {
  box, button, Cell, control, ExportButton, IconButton, Pill, PillTabs, SearchBox, TableCard, Toolbar, usePager, Window, type Tone,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { ActionError, api, dateTime, downloadCsv, Field, inForm, Note, rupees, toPaise, Two, useAction } from './parts'

/*
 * A seller asks for a payout. Here an admin approves it, pays it outside the panel and marks it as paid.
 * Nothing here moves money.
 */

const listSchema = z.array(adminWithdrawalSchema)
/** The server sends at most this many requests. */
const MOST_ROWS = 500
const fetchPage = async () => {
  const [rows, settings] = await Promise.all([api('/withdrawals', listSchema), api('/withdrawal-settings', sellerWithdrawalSettingsSchema)])
  return { rows, settings }
}

const statuses: Record<WithdrawalStatus, { label: string; tone: Tone }> = {
  requested: { label: 'Pending', tone: 'amber' },
  approved: { label: 'Approved, to pay', tone: 'blue' },
  paid: { label: 'Paid', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
  cancelled: { label: 'Cancelled', tone: 'grey' },
}
type Tab = WithdrawalStatus | 'all'
const tabs: Tab[] = ['all', 'requested', 'approved', 'paid', 'rejected', 'cancelled']
const nameOf = (row: AdminWithdrawalDto) => row.storeName || 'A removed store'

type Open = { row: AdminWithdrawalDto; what: 'view' | 'reject' | 'pay' }

export function SellerWithdrawalsPage() {
  const state = useLoad(fetchPage)
  return (
    <LoadState {...state}>{({ rows, settings }) => <Requests rows={rows} settings={settings} reload={state.reload} />}</LoadState>
  )
}

function Requests({ rows, settings, reload }: { rows: AdminWithdrawalDto[]; settings: SellerWithdrawalSettings; reload: () => Promise<void> }) {
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<Open>()
  const { run, busy, error } = useAction()

  const found = rows.filter(
    (row) => (tab === 'all' || row.status === tab) && `${row.storeName} ${row.storePhone}`.toLowerCase().includes(query.trim().toLowerCase())
  )
  const { shown, start, pager } = usePager(found)

  const answer = (row: AdminWithdrawalDto, action: 'approve' | 'reject' | 'pay', body?: unknown) =>
    run(async () => {
      await api(`/withdrawals/${row.id}/${action}`, adminWithdrawalSchema, { method: 'POST', body })
      await reload()
    })
  const approve = (row: AdminWithdrawalDto) => {
    if (window.confirm(`Approve ${rupees(row.amountPaise)} for ${nameOf(row)}? It then waits for you to pay it.`)) void answer(row, 'approve')
  }
  const close = () => setOpen(undefined)

  return (
    <div className="space-y-6">
      <Minimum settings={settings} reload={reload} />
      <div className="flex flex-wrap items-center gap-3">
        <PillTabs
          value={tab}
          onChange={setTab}
          tabs={tabs.map((value) => ({
            value,
            label: value === 'all' ? 'All' : statuses[value].label,
            count: value === 'all' ? rows.length : rows.filter((row) => row.status === value).length,
          }))}
        />
      </div>
      <Toolbar note="Requests of sellers to be paid what is due to their stores.">
        <SearchBox label="Search by seller name" value={query} onChange={setQuery} />
        <ExportButton
          disabled={!found.length}
          // Where to pay is private, so it is not in the file.
          onClick={() =>
            downloadCsv(
              'grocery-seller-withdrawals',
              ['Amount', 'Seller', 'Phone', 'Requested', 'Status', 'Paid', 'Reference'],
              found.map((row) => [
                row.amountPaise / 100,
                nameOf(row),
                row.storePhone,
                dateTime(row.createdAt),
                statuses[row.status].label,
                row.paidAt ? dateTime(row.paidAt) : '',
                row.reference,
              ])
            )
          }
        />
      </Toolbar>
      {!open && <ActionError error={error} />}
      <TableCard
        columns={['SI', 'Amount', 'Seller Name', 'Due Now', 'Request Time', 'Status', 'Action']}
        isEmpty={!found.length}
        empty="No requests found"
        emptyNote="A request shows here when a seller asks for a payout."
        footer={pager}
      >
        {shown.map((row, index) => (
          <tr key={row.id} className="hover:bg-slate-50/80">
            <Cell>{start + index + 1}</Cell>
            <Cell className="font-semibold text-slate-900">{rupees(row.amountPaise)}</Cell>
            <Cell>
              <Two top={nameOf(row)} bottom={row.storePhone} />
            </Cell>
            <Cell>{rupees(row.duePaise)}</Cell>
            <Cell>{dateTime(row.createdAt)}</Cell>
            <Cell>
              <Pill tone={statuses[row.status].tone}>{statuses[row.status].label}</Pill>
              {row.rejectionReason && <p className="mt-1 max-w-xs text-xs text-slate-500">{row.rejectionReason}</p>}
            </Cell>
            <Cell className="whitespace-nowrap">
              <IconButton icon={Eye} label="View details" onClick={() => setOpen({ row, what: 'view' })} />
              {row.status === 'requested' && <IconButton icon={Check} label="Approve" disabled={busy} onClick={() => approve(row)} />}
              {row.status === 'approved' && <IconButton icon={Banknote} label="Mark as paid" onClick={() => setOpen({ row, what: 'pay' })} />}
              {(row.status === 'requested' || row.status === 'approved') && (
                <IconButton icon={X} label="Reject" tone="red" onClick={() => setOpen({ row, what: 'reject' })} />
              )}
            </Cell>
          </tr>
        ))}
      </TableCard>
      {rows.length === MOST_ROWS && <Note>Only the newest {MOST_ROWS} requests are shown.</Note>}
      <Note>
        “Due now” is the store's share of its delivered orders, less the cash it took at the door and less what was paid. Every Grocery order
        is cash on delivery today and the store keeps that cash, so nothing is due until customers can pay online.
      </Note>
      {open?.what === 'view' && <Details row={open.row} onClose={close} />}
      {open?.what === 'reject' && (
        <Reject row={open.row} busy={busy} error={error} onClose={close} onReject={(reason) => void answer(open.row, 'reject', { reason }).then((ok) => ok && close())} />
      )}
      {open?.what === 'pay' && (
        <Pay row={open.row} busy={busy} error={error} onClose={close} onPay={(reference) => void answer(open.row, 'pay', { reference }).then((ok) => ok && close())} />
      )}
    </div>
  )
}

function Minimum({ settings, reload }: { settings: SellerWithdrawalSettings; reload: () => Promise<void> }) {
  const [text, setText] = useState(inForm(settings.minWithdrawalPaise))
  const { run, busy, error } = useAction()
  const isSame = toPaise(text) === settings.minWithdrawalPaise
  return (
    <>
      <Toolbar note="The smallest payout a seller can ask for. 0 is no minimum.">
        <form
          className="flex flex-wrap items-center gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => {
              await api('/withdrawal-settings', sellerWithdrawalSettingsSchema, { method: 'PUT', body: { minWithdrawalPaise: toPaise(text) } })
              await reload()
            })
          }}
        >
          <label className="flex items-center gap-3 text-sm font-medium text-slate-700">
            Seller Withdraw Min (₹)
            <input type="number" min={0} step={0.01} required value={text} onChange={(e) => setText(e.target.value)} className={`${control} w-32`} />
          </label>
          <button type="submit" disabled={busy || isSame} className={button}>
            Save
          </button>
        </form>
      </Toolbar>
      <ActionError error={error} />
    </>
  )
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt className="text-xs font-semibold text-slate-500">{label}</dt>
    <dd className="mt-1 font-medium break-words text-slate-900">{value}</dd>
  </div>
)
const PayTo = ({ row }: { row: AdminWithdrawalDto }) => (
  <dl className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
    <Line label="Withdrawal method" value={row.payTo.method} />
    {row.payTo.details.map(({ name, value }) => (
      <Line key={name} label={name} value={value} />
    ))}
  </dl>
)

const Details = ({ row, onClose }: { row: AdminWithdrawalDto; onClose: () => void }) => (
  <Window title="Withdraw Request Details" onClose={onClose}>
    <dl className="grid gap-4 sm:grid-cols-2">
      <Line label="Amount" value={rupees(row.amountPaise)} />
      <Line label="Status" value={statuses[row.status].label} />
      <Line label="Seller" value={nameOf(row)} />
      <Line label="Phone" value={row.storePhone || '—'} />
      <Line label="Request time" value={dateTime(row.createdAt)} />
      {row.decidedAt && (
        <Line
          label={row.status === 'rejected' ? 'Rejected' : 'Approved'}
          value={`${dateTime(row.decidedAt)}${row.decidedByName ? ` by ${row.decidedByName}` : ''}`}
        />
      )}
      {row.paidAt && <Line label="Paid" value={dateTime(row.paidAt)} />}
      {row.reference && <Line label="Reference" value={row.reference} />}
      {row.rejectionReason && <Line label="Rejection reason" value={row.rejectionReason} />}
      {row.note && <Line label="Note of the seller" value={row.note} />}
    </dl>
    <PayTo row={row} />
  </Window>
)

type AnswerProps = { row: AdminWithdrawalDto; busy: boolean; error?: string; onClose: () => void }

function Reject({ row, busy, error, onClose, onReject }: AnswerProps & { onReject: (reason: string) => void }) {
  const [reason, setReason] = useState('')
  return (
    <Window
      title="Reject Withdrawal Request"
      note={`${rupees(row.amountPaise)} for ${nameOf(row)}`}
      submit="Reject"
      isBlocked={busy || reason.trim().length < 3}
      onSubmit={() => onReject(reason.trim())}
      onClose={onClose}
    >
      <Field label="Rejection reason">
        <textarea rows={4} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="The seller will read this" className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

function Pay({ row, busy, error, onClose, onPay }: AnswerProps & { onPay: (reference: string) => void }) {
  const [reference, setReference] = useState('')
  const tooMuch = row.amountPaise > row.duePaise
  return (
    <Window
      title={`Pay ${rupees(row.amountPaise)} to ${nameOf(row)}`}
      note="Pay it outside the panel first. Then mark it as paid here."
      submit="Mark as paid"
      isBlocked={busy || tooMuch}
      onSubmit={() => onPay(reference.trim())}
      onClose={onClose}
    >
      <PayTo row={row} />
      {tooMuch && (
        <p className="text-rose-700">
          Only {rupees(row.duePaise)} is due to this store now. Reject the request, so the seller can ask again for what is due.
        </p>
      )}
      <Field label="Reference" note="It cannot be taken back afterwards, so do this only once the money has left.">
        <input maxLength={80} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Bank or UPI number of the payment" className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

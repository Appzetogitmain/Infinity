import { useCallback, useState, type ReactNode } from 'react'
import { CheckCircle2, Eye, Wallet, XCircle } from 'lucide-react'
import { z } from 'zod'
import { minimumWithdrawalSchema } from '@shared/contracts/food/finance'
import { adminWithdrawalSchema, withdrawalStatuses, type AdminWithdrawalDto, type WithdrawalStatus } from '@shared/contracts/food/withdrawals'
import {
  ActionError, box, button, card, Cell, control, Field, IconButton, Pill, PillTabs, SearchBox, smallButton, TableCard, useAction, usePager,
  Window, type Tone,
} from '../../../admin/look'
import { LoadState } from '../../../shell/Page'
import { useLoad } from '../../../shell/useLoad'
import { MethodOptions, methodNames, ReasonWindow } from './Movement'
import { api, dateTime, inForm, Note, rupees, toPaise, Two } from './parts'
import { ExportMenu, ListTitle } from './reportParts'

/*
 * A restaurant asks for a payout in its app. Here an admin approves it, pays it outside the panel and marks it
 * as paid, which writes the payout into the same ledger as the settlements page. Nothing here moves money.
 */

const listSchema = z.array(adminWithdrawalSchema)
/** The server sends at most this many requests. */
const MOST_ROWS = 500
type Tab = WithdrawalStatus | 'all'
const statusNames: Record<WithdrawalStatus, string> = {
  requested: 'Pending',
  approved: 'Approved, to pay',
  paid: 'Paid',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}
const statusTones: Record<WithdrawalStatus, Tone> = { requested: 'blue', approved: 'amber', paid: 'green', rejected: 'red', cancelled: 'grey' }
const tabs: { value: Tab; label: string }[] = [
  { value: 'all', label: 'All' },
  ...withdrawalStatuses.map((value) => ({ value, label: statusNames[value] })),
]
const nameOf = (row: AdminWithdrawalDto) => row.restaurantName || 'A removed restaurant'
const isOpen = (row: AdminWithdrawalDto) => row.status === 'requested' || row.status === 'approved'
const isTooMuch = (row: AdminWithdrawalDto) => isOpen(row) && row.amountPaise > row.duePaise

const StatusPill = ({ row }: { row: AdminWithdrawalDto }) => (
  <Pill tone={row.paid?.isReversed ? 'red' : statusTones[row.status]}>{row.paid?.isReversed ? 'Paid, taken back' : statusNames[row.status]}</Pill>
)

/* ---------- The smallest request ---------- */

const fetchMinimum = () => api('/withdrawals/minimum', minimumWithdrawalSchema)

function MinimumForm({ minimumPaise, onSaved }: { minimumPaise: number; onSaved: () => Promise<void> }) {
  const [value, setValue] = useState(inForm(minimumPaise))
  const { run, busy, error } = useAction()
  const paise = toPaise(value)
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault()
        void run(async () => {
          await api('/withdrawals/minimum', minimumWithdrawalSchema, { method: 'PUT', body: { minimumPaise: paise } })
          await onSaved()
        })
      }}
    >
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3">
        <Wallet className="size-5 text-blue-600" />
        <label className="flex items-center gap-3 text-sm font-semibold text-blue-900">
          Smallest withdrawal (₹)
          <input type="number" required min={0} step={0.01} value={value} onChange={(e) => setValue(e.target.value)} className={`${control} w-32`} />
        </label>
        <button type="submit" disabled={busy || value === '' || !(paise >= 0) || paise === minimumPaise} className={button}>
          Save
        </button>
      </div>
      <ActionError error={error} />
    </form>
  )
}

/* ---------- Windows ---------- */

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <p className="text-xs font-semibold text-slate-500 uppercase">{label}</p>
    <div className="mt-1 text-sm font-medium break-words text-slate-900">{children}</div>
  </div>
)

/** Where the owner wants the money. Only admins see this page, and the details are needed to pay. */
const PayTo = ({ account }: Pick<AdminWithdrawalDto, 'account'>) => (
  <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
    {account.kind === 'upi' ? (
      <Fact label="UPI ID">{account.upiId}</Fact>
    ) : (
      <>
        <Fact label="Account holder">{account.holder}</Fact>
        <Fact label="Account number">{account.number}</Fact>
        <Fact label="IFSC code">{account.ifsc}</Fact>
      </>
    )}
  </div>
)

const DetailsWindow = ({ row, onClose }: { row: AdminWithdrawalDto; onClose: () => void }) => (
  <Window title="Withdraw Request Details" onClose={onClose}>
    <div className="grid grid-cols-2 gap-4">
      <Fact label="Amount">{rupees(row.amountPaise)}</Fact>
      <Fact label="Due now">{rupees(row.duePaise)}</Fact>
      <Fact label="Restaurant name">{nameOf(row)}</Fact>
      <Fact label="Phone">{row.restaurantPhone || '—'}</Fact>
      <Fact label="Request time">{dateTime(row.createdAt)}</Fact>
      <Fact label="Status">
        <StatusPill row={row} />
      </Fact>
      {row.decidedAt && (
        <Fact label={row.status === 'rejected' ? 'Rejected time' : 'Approved time'}>
          {dateTime(row.decidedAt)}
          {row.decidedByName && ` by ${row.decidedByName}`}
        </Fact>
      )}
      {row.paid && (
        <Fact label="Paid">
          {[methodNames[row.paid.method], row.paid.reference, dateTime(row.paid.paidAt)].filter(Boolean).join(' · ')}
        </Fact>
      )}
    </div>
    {row.note && <Fact label="Note from the restaurant">{row.note}</Fact>}
    {row.rejectionReason && <Fact label="Rejection reason">{row.rejectionReason}</Fact>}
    {row.paid?.isReversed && <p className="text-sm text-rose-700">The payout was taken back in the ledger. The money is due again.</p>}
    <PayTo account={row.account} />
  </Window>
)

/** Marks one approved request as paid. */
function PayWindow({ row, onPaid, onClose }: { row: AdminWithdrawalDto; onPaid: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const [method, setMethod] = useState<string>(row.account.kind)
  const [reference, setReference] = useState('')
  const [note, setNote] = useState('')
  const save = () =>
    void run(async () => {
      await api(`/withdrawals/${row.id}/pay`, adminWithdrawalSchema, { method: 'POST', body: { method, reference, note } })
      await onPaid()
      onClose()
    })
  return (
    <Window
      title={`Pay ${rupees(row.amountPaise)} to ${nameOf(row)}`}
      note="Pay it outside the panel first. This writes the payout into the ledger and closes the request."
      onClose={onClose}
      onSubmit={save}
      submit="Mark as paid"
      isBlocked={busy || isTooMuch(row)}
    >
      <PayTo account={row.account} />
      {isTooMuch(row) && (
        <p className="text-sm text-rose-700">
          Only {rupees(row.duePaise)} is due to this restaurant now, less than it asked for. Reject the request, so the owner can ask again for
          what is due.
        </p>
      )}
      <Field label="Paid by">
        <select value={method} onChange={(e) => setMethod(e.target.value)} className={box}>
          <MethodOptions />
        </select>
      </Field>
      <Field label="Reference">
        <input maxLength={80} placeholder="Bank or UPI number" value={reference} onChange={(e) => setReference(e.target.value)} className={box} />
      </Field>
      <Field label="Note" note="The restaurant can read this.">
        <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

function ApproveWindow({ row, onSaved, onClose }: { row: AdminWithdrawalDto; onSaved: () => Promise<unknown>; onClose: () => void }) {
  const { run, busy, error } = useAction()
  const save = () =>
    void run(async () => {
      await api(`/withdrawals/${row.id}/approve`, adminWithdrawalSchema, { method: 'POST' })
      await onSaved()
      onClose()
    })
  return (
    <Window title="Approve this request?" onClose={onClose} onSubmit={save} submit="Approve" isBlocked={busy}>
      <p>
        {nameOf(row)} asks for <strong>{rupees(row.amountPaise)}</strong>, and {rupees(row.duePaise)} is due to it now. After you approve it, the
        request waits for you to pay it and mark it as paid.
      </p>
      <ActionError error={error} />
    </Window>
  )
}

/* ---------- The page ---------- */

const exportColumns = ['SI', 'Amount', 'Restaurant Name', 'Phone', 'Request Time', 'Approved/Rejected Time', 'Processed By', 'Status', 'Rejection Reason']

export function WithdrawalRequestsPage() {
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<{ id: string; show: 'details' | 'approve' | 'pay' | 'reject' }>()
  const fetchRows = useCallback(() => api(`/withdrawals${tab === 'all' ? '' : `?status=${tab}`}`, listSchema), [tab])
  const state = useLoad(fetchRows)
  const minimum = useLoad(fetchMinimum)
  // The rows of the last tab stay until the new ones are here, so the tab is checked again.
  const wanted = query.trim().toLowerCase()
  const found = (state.data ?? []).filter(
    (row) => (tab === 'all' || row.status === tab) && `${row.restaurantName} ${row.restaurantPhone} ${row.amountPaise / 100}`.toLowerCase().includes(wanted)
  )
  const { shown, start, pager } = usePager(found)
  const chosen = state.data?.find((row) => row.id === open?.id)
  const close = () => setOpen(undefined)

  return (
    <>
      <div className={`${card} flex flex-wrap items-center justify-between gap-4 p-6`}>
        <p className="max-w-md text-sm text-slate-500">
          Restaurants ask for a payout in their app. Approve a request, pay it outside the panel, then mark it as paid.
        </p>
        {minimum.data && <MinimumForm key={minimum.data.minimumPaise} minimumPaise={minimum.data.minimumPaise} onSaved={minimum.reload} />}
        <ActionError error={minimum.error} />
      </div>
      <PillTabs value={tab} onChange={setTab} tabs={tabs} />
      <LoadState {...state}>
        {(rows) => (
          <div className="space-y-6">
            <ListTitle title="Withdraw Requests" total={found.length}>
              <SearchBox value={query} onChange={setQuery} label="Search restaurant or amount" />
              <ExportMenu
                title="Restaurant Withdraws"
                columns={exportColumns}
                disabled={!found.length}
                load={() =>
                  found.map((row, index) => [
                    index + 1, row.amountPaise / 100, nameOf(row), row.restaurantPhone, dateTime(row.createdAt),
                    row.decidedAt ? dateTime(row.decidedAt) : '', row.decidedByName, statusNames[row.status], row.rejectionReason,
                  ])
                }
              />
            </ListTitle>
            <TableCard
              columns={['SI', 'Amount', 'Restaurant Name', 'Due Now', 'Request Time', 'Status', 'Action']}
              isEmpty={!found.length}
              empty="No Data Found"
              emptyNote={rows.length ? 'No withdraw request matches your filters.' : 'A request shows here as soon as a restaurant asks for a payout.'}
              footer={pager}
            >
              {shown.map((row, index) => (
                <tr key={row.id} className="hover:bg-slate-50/80">
                  <Cell>{start + index + 1}</Cell>
                  <Cell className="font-medium text-slate-900">{rupees(row.amountPaise)}</Cell>
                  <Cell>
                    <Two top={nameOf(row)} bottom={row.restaurantPhone} />
                  </Cell>
                  <Cell>
                    <Two top={rupees(row.duePaise)} bottom={isTooMuch(row) ? 'Less than it asked for' : undefined} />
                  </Cell>
                  <Cell className="whitespace-nowrap">{dateTime(row.createdAt)}</Cell>
                  <Cell>
                    <StatusPill row={row} />
                  </Cell>
                  <Cell>
                    <div className="flex items-center gap-1 whitespace-nowrap">
                      <IconButton icon={Eye} tone="grey" label="View details" onClick={() => setOpen({ id: row.id, show: 'details' })} />
                      {row.status === 'requested' && <IconButton icon={CheckCircle2} label="Approve" onClick={() => setOpen({ id: row.id, show: 'approve' })} />}
                      {isOpen(row) && <IconButton icon={XCircle} tone="red" label="Reject" onClick={() => setOpen({ id: row.id, show: 'reject' })} />}
                      {row.status === 'approved' && (
                        <button type="button" className={smallButton} onClick={() => setOpen({ id: row.id, show: 'pay' })}>
                          Mark as paid
                        </button>
                      )}
                    </div>
                  </Cell>
                </tr>
              ))}
            </TableCard>
            {rows.length === MOST_ROWS && <Note>Only the newest {MOST_ROWS} requests are shown.</Note>}
            <Note>
              “Due now” is the restaurant's share of its delivered orders, less every payout in the ledger. Marking a request as paid adds a payout
              to that ledger, so it also shows under Restaurant Settlements, where a wrong entry can be taken back. A new smallest withdrawal
              counts for new requests only.
            </Note>
          </div>
        )}
      </LoadState>
      {chosen && open?.show === 'details' && <DetailsWindow row={chosen} onClose={close} />}
      {chosen && open?.show === 'approve' && <ApproveWindow row={chosen} onSaved={state.reload} onClose={close} />}
      {chosen && open?.show === 'pay' && <PayWindow row={chosen} onPaid={state.reload} onClose={close} />}
      {chosen && open?.show === 'reject' && (
        <ReasonWindow
          title="Reject Withdrawal Request"
          note={`${nameOf(chosen)}, ${rupees(chosen.amountPaise)}. The restaurant will read the reason.`}
          label="Rejection reason"
          submit="Reject"
          onSave={async (reason) => {
            await api(`/withdrawals/${chosen.id}/reject`, adminWithdrawalSchema, { method: 'POST', body: { reason } })
            await state.reload()
          }}
          onClose={close}
        />
      )}
    </>
  )
}

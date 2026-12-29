import { useCallback, useEffect, useState } from 'react'
import { IndianRupee, Users } from 'lucide-react'
import { customerWalletsSchema, walletSchema, type CustomerWallets, type WalletDto } from '@shared/contracts/payments'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { dateTime, rupees, toPaise, words } from '../kit'
import {
  ActionError, box, Cell, Field, Pill, PillTabs, SearchBox, smallButton, StatCards, TableCard, Thumb, Toolbar, useAction, Window,
} from '../look'

const PAGE = 50

/** What each customer has in their wallet. One wallet pays for every module. */
export function Wallets() {
  const [typed, setTyped] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<CustomerWallets['rows'][number]>()
  const close = useCallback(() => setOpen(undefined), [])

  // The server searches, so it is asked once the typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(typed.trim())
      setPage(0)
    }, 350)
    return () => clearTimeout(timer)
  }, [typed])

  const fetchPage = useCallback(() => {
    const query = new URLSearchParams({ offset: String(page * PAGE), limit: String(PAGE), ...(search && { search }) })
    return adminSession.request(`/wallets?${query}`, customerWalletsSchema)
  }, [page, search])
  const state = useLoad(fetchPage)

  return (
    <div className="space-y-5">
      {open && <WalletWindow key={open.id} customer={open} onClose={close} onChanged={state.reload} />}
      <StatCards
        stats={[
          {
            label: 'Money in all wallets',
            value: state.data && rupees(state.data.heldPaise),
            note: 'Customers can spend it in every service',
            icon: IndianRupee,
            tone: 'green',
          },
          {
            label: search ? 'Customers found' : 'Customers',
            value: state.data?.total,
            note: 'The fullest wallets are listed first',
            icon: Users,
          },
        ]}
      />
      <Toolbar note="One wallet for each customer. Open it to see the history, add money or take money off.">
        <SearchBox label="Search name or phone" value={typed} onChange={(value) => setTyped(value.slice(0, 80))} />
      </Toolbar>
      <LoadState {...state}>
        {({ rows, total }) => (
          <TableCard
            columns={['Customer', 'Phone', { label: 'Wallet balance', className: 'text-right' }, { label: 'Action', className: 'text-right' }]}
            isEmpty={!rows.length}
            empty="No customers found"
            emptyNote={search ? 'Try another name or phone number.' : undefined}
            footer={
              total > PAGE && (
                <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
                  <span>
                    {page * PAGE + 1} to {Math.min((page + 1) * PAGE, total)} of {total.toLocaleString('en-IN')}
                  </span>
                  <div className="flex gap-2">
                    <button type="button" className={smallButton} disabled={page === 0} onClick={() => setPage(page - 1)}>
                      Previous
                    </button>
                    <button type="button" className={smallButton} disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>
                      Next
                    </button>
                  </div>
                </div>
              )
            }
          >
            {rows.map((customer) => (
              <tr key={customer.id} className="hover:bg-slate-50">
                <Cell>
                  <div className="flex items-center gap-3">
                    <Thumb src="" name={customer.name || '#'} className="size-10" />
                    <span className="font-semibold text-slate-900">{customer.name || 'No name yet'}</span>
                  </div>
                </Cell>
                <Cell className="whitespace-nowrap">{customer.phone}</Cell>
                <Cell className="text-right font-bold whitespace-nowrap">
                  <span className={amountColour(customer.balancePaise)}>{rupees(customer.balancePaise)}</span>
                </Cell>
                <Cell className="text-right">
                  <button type="button" className={smallButton} aria-label={`Open the wallet of ${customer.name || customer.phone}`} onClick={() => setOpen(customer)}>
                    Open wallet
                  </button>
                </Cell>
              </tr>
            ))}
          </TableCard>
        )}
      </LoadState>
    </div>
  )
}

const amountColour = (paise: number) => (paise < 0 ? 'text-rose-600' : paise > 0 ? 'text-emerald-700' : 'text-slate-400')

/** Entry kinds that need better words than their own name. */
const kinds: Record<string, string> = {
  adjustment: 'By an admin',
  payment: 'Paid for an order',
  topup: 'Added with Razorpay',
  referral: 'Referral reward',
}
const QUICK = [100, 500, 1000, 2000]

/** One customer's balance, a change to it, and everything that ever moved it. */
function WalletWindow({ customer, onClose, onChanged }: {
  customer: CustomerWallets['rows'][number]
  onClose: () => void
  onChanged: () => Promise<unknown>
}) {
  const { id } = customer
  const fetchWallet = useCallback(() => adminSession.request(`/wallets/${id}`, walletSchema), [id])
  const state = useLoad(fetchWallet)
  const { run, busy, error } = useAction()
  const [direction, setDirection] = useState<'add' | 'take'>('add')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  // The same key until it worked, so a second try never books the money twice.
  const [key, setKey] = useState(() => crypto.randomUUID())
  const [done, setDone] = useState('')

  const balance = state.data?.balancePaise
  const paise = toPaise(amount) || 0
  const isTooMuch = direction === 'take' && balance !== undefined && paise > Math.max(0, balance)
  const isReady = !busy && balance !== undefined && paise > 0 && !isTooMuch && note.trim().length >= 3
  const verb = direction === 'add' ? 'Add' : 'Take off'

  const save = () => {
    if (!isReady) return
    setDone('')
    void run(async () => {
      const body = { amountPaise: direction === 'take' ? -paise : paise, note: note.trim() }
      state.setData(await adminSession.request(`/wallets/${id}/adjustments`, walletSchema, { method: 'POST', body, headers: { 'Idempotency-Key': key } }))
      setKey(crypto.randomUUID())
      setDone(`${rupees(paise)} ${direction === 'add' ? 'added' : 'taken off'}.`)
      setAmount('')
      setNote('')
      await onChanged()
    })
  }

  return (
    <Window
      wide
      title={customer.name || 'No name yet'}
      note={customer.phone}
      onClose={onClose}
      onSubmit={save}
      submit={busy ? 'Saving…' : paise > 0 ? `${verb} ${rupees(paise)}` : verb}
      isBlocked={!isReady}
    >
      <LoadState {...state}>
        {(wallet) => (
          <div className="space-y-5">
            <div className="rounded-2xl bg-slate-900 px-5 py-4 text-white">
              <p className="text-xs font-medium text-slate-300">Wallet balance</p>
              <p className="mt-1 text-3xl font-bold">{rupees(wallet.balancePaise)}</p>
            </div>

            <div className="space-y-4 rounded-2xl border border-slate-200 p-4">
              <PillTabs
                value={direction}
                onChange={setDirection}
                tabs={[{ value: 'add', label: 'Add money' }, { value: 'take', label: 'Take off' }]}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Amount (₹)">
                  <input type="number" min={0.01} max={100000} step={0.01} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={box} />
                </Field>
                <Field label="Reason" note="Kept in the history. The customer is not sent a message.">
                  <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className={box} />
                </Field>
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK.map((value) => (
                  <button key={value} type="button" className={smallButton} onClick={() => setAmount(String(value))}>
                    ₹{value.toLocaleString('en-IN')}
                  </button>
                ))}
              </div>
              {isTooMuch && (
                <p role="alert" className="text-sm text-rose-600">
                  This is more than the {rupees(Math.max(0, wallet.balancePaise))} in the wallet.
                </p>
              )}
              {done && <p role="status" className="text-sm font-medium text-emerald-700">{done}</p>}
              <ActionError error={error} />
            </div>

            <History entries={wallet.entries} />
          </div>
        )}
      </LoadState>
    </Window>
  )
}

function History({ entries }: { entries: WalletDto['entries'] }) {
  return (
    <div className="space-y-2">
      <h3 className="text-sm font-bold text-slate-900">History</h3>
      <TableCard
        columns={['Date', 'What', 'Note', { label: 'Amount', className: 'text-right' }]}
        isEmpty={!entries.length}
        empty="No money has moved yet"
      >
        {entries.map((entry) => (
          <tr key={entry.id}>
            <Cell className="whitespace-nowrap">{dateTime(entry.createdAt)}</Cell>
            <Cell>
              <Pill tone={entry.amountPaise < 0 ? 'amber' : 'green'}>{kinds[entry.kind] ?? words(entry.kind.replaceAll('.', ' '))}</Pill>
            </Cell>
            <Cell>{entry.note || '—'}</Cell>
            <Cell className="text-right font-bold whitespace-nowrap">
              <span className={amountColour(entry.amountPaise)}>
                {entry.amountPaise > 0 ? '+' : ''}
                {rupees(entry.amountPaise)}
              </span>
            </Cell>
          </tr>
        ))}
      </TableCard>
    </div>
  )
}

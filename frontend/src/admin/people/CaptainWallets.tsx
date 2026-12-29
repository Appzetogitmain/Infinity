import { useCallback, useState } from 'react'
import { z } from 'zod'
import { Banknote, Ban, HandCoins, Send } from 'lucide-react'
import type { Decision } from '@shared/contracts/accounts'
import {
  adminWithdrawalSchema,
  captainRulesSchema,
  captainWalletsSchema,
  walletSchema,
  type CaptainMoney,
  type CaptainRules,
  type CaptainWallets,
} from '@shared/contracts/payments'
import { LoadState } from '../../shell/Page'
import { adminSession } from '../../shell/session'
import { useLoad } from '../../shell/useLoad'
import { Badge, DataTable, dateTime, Decide, inForm, rupees, toPaise, Two } from '../kit'
import { ActionError, box, button, Field, Panel, Pill, PillTabs, smallButton, StatCards, useAction, Window } from '../look'

/** Global > Captain Wallet: one wallet for each captain, for every job. Red is cash they hold, green is what we owe them. */

type Captain = CaptainWallets['rows'][number]

const fetchWallets = () => adminSession.request('/captain-wallets', captainWalletsSchema)
const cashOf = (row: Captain) => Math.max(0, -row.balancePaise)
const earningOf = (row: Captain) => Math.max(0, row.balancePaise)
const red = (paise: number) => <span className={paise ? 'font-medium text-rose-600' : 'text-slate-400'}>{rupees(paise)}</span>
const green = (paise: number) => <span className={paise ? 'font-medium text-emerald-600' : 'text-slate-400'}>{rupees(paise)}</span>

/* ---------- Wallets ---------- */

/** Cash a captain handed in, or earnings sent to them without a request. */
function MoneyWindow({ captain, type, onClose, onSaved }: { captain: Captain; type: CaptainMoney['type']; onClose: () => void; onSaved: () => Promise<void> }) {
  const isCash = type === 'cash_received'
  const most = isCash ? cashOf(captain) : earningOf(captain)
  const { run, busy, error } = useAction()
  const [amount, setAmount] = useState(inForm(most))
  const [note, setNote] = useState('')
  // The same key until the window closes, so a second tap never books the money twice.
  const [key] = useState(() => crypto.randomUUID())
  const paise = toPaise(amount) || 0

  const save = () =>
    void run(async () => {
      const body: CaptainMoney = { type, amountPaise: paise, note: note.trim() }
      await adminSession.request(`/captain-wallets/${captain.id}`, z.null(), { method: 'POST', body, headers: { 'Idempotency-Key': key } })
      await onSaved()
      onClose()
    })

  return (
    <Window
      title={isCash ? 'Cash received' : 'Pay the captain'}
      note={`${captain.name || 'No name yet'} · ${captain.phone}`}
      onClose={onClose}
      onSubmit={save}
      submit={busy ? 'Saving…' : 'Save'}
      isBlocked={busy || paise <= 0 || paise > most}
    >
      <p className="text-slate-600">
        {isCash ? 'Take the cash first, then record it here.' : 'Send the money first, then record it here.'} {isCash ? 'Cash held' : 'Earnings'}: {rupees(most)}.
      </p>
      <Field label="Amount (₹)" note={paise > most ? `At most ${rupees(most)}.` : undefined}>
        <input type="number" min={0.01} step={0.01} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={box} />
      </Field>
      <Field label="Note" note="Such as the UPI reference. Kept in the history.">
        <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} className={box} />
      </Field>
      <ActionError error={error} />
    </Window>
  )
}

const kinds: Record<string, string> = {
  'ride.cash': 'Cash ride',
  'ride.online': 'Online ride',
  'delivery.cash': 'Cash delivery',
  'delivery.pay': 'Delivery pay',
  'cash.received': 'Cash handed in',
  payout: 'Paid to captain',
  withdrawal: 'Withdrawal',
  'withdrawal.returned': 'Withdrawal refused',
  topup: 'Money added',
  adjustment: 'Correction',
  referral: 'Invitation reward',
}

function HistoryWindow({ captain, onClose }: { captain: Captain; onClose: () => void }) {
  const fetchOne = useCallback(() => adminSession.request(`/wallets/${captain.id}`, walletSchema), [captain.id])
  const state = useLoad(fetchOne)
  return (
    <Window wide title={captain.name || 'No name yet'} note={`${captain.phone} · the latest 50 changes`} onClose={onClose}>
      <LoadState {...state}>
        {({ entries }) =>
          entries.length ? (
            <ul className="divide-y divide-slate-100">
              {entries.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-3 py-2.5">
                  <Two top={kinds[entry.kind] ?? entry.kind} bottom={[dateTime(entry.createdAt), entry.note].filter(Boolean).join(' · ')} />
                  <span className={`font-medium ${entry.amountPaise < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>{rupees(entry.amountPaise)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-slate-500">Nothing has moved yet.</p>
          )
        }
      </LoadState>
    </Window>
  )
}

type Tab = 'all' | 'cash' | 'pay' | 'blocked'
type Open = { captain: Captain; what: CaptainMoney['type'] | 'history' }

export function CaptainWalletsPage() {
  const state = useLoad(fetchWallets)
  const [tab, setTab] = useState<Tab>('all')
  const [open, setOpen] = useState<Open>()
  return (
    <LoadState {...state}>
      {({ rows, rules }) => {
        const lists: Record<Tab, Captain[]> = {
          all: rows,
          cash: rows.filter(cashOf),
          pay: rows.filter(earningOf),
          blocked: rows.filter((row) => row.isBlocked),
        }
        const sum = (of: (row: Captain) => number) => rows.reduce((total, row) => total + of(row), 0)
        return (
          <div className="space-y-5">
            <StatCards
              stats={[
                { label: 'Cash with captains', value: rupees(sum(cashOf)), note: `Held by ${lists.cash.length}`, icon: Banknote, tone: 'red' },
                { label: 'Earnings to pay', value: rupees(sum(earningOf)), note: `To ${lists.pay.length}`, icon: HandCoins, tone: 'green' },
                { label: 'Asked for, not paid', value: rupees(sum((row) => row.requestedPaise)), note: 'See Withdrawal Requests', icon: Send, tone: 'blue' },
                {
                  label: 'Blocked from new jobs',
                  value: lists.blocked.length,
                  note: rules.cashLimitPaise ? `Cash limit ${rupees(rules.cashLimitPaise)}` : 'No cash limit is set',
                  icon: Ban,
                  tone: 'amber',
                },
              ]}
            />
            <DataTable
              tools={
                <PillTabs
                  value={tab}
                  onChange={setTab}
                  tabs={[
                    { value: 'all', label: 'All', count: lists.all.length },
                    { value: 'cash', label: 'Holding cash', count: lists.cash.length },
                    { value: 'pay', label: 'To pay', count: lists.pay.length },
                    { value: 'blocked', label: 'Blocked', count: lists.blocked.length },
                  ]}
                />
              }
              columns={['Captain', 'Cash held', 'Earnings', 'Asked for', 'New jobs', 'Action']}
              rows={lists[tab].map((captain) => ({
                key: captain.id,
                search: `${captain.name} ${captain.phone}`,
                cells: [
                  <Two top={captain.name || 'No name yet'} bottom={captain.phone} />,
                  red(cashOf(captain)),
                  green(earningOf(captain)),
                  captain.requestedPaise ? rupees(captain.requestedPaise) : '—',
                  <Pill tone={captain.isBlocked ? 'red' : 'green'}>{captain.isBlocked ? 'Blocked' : 'Allowed'}</Pill>,
                  <span className="flex gap-2">
                    {cashOf(captain) > 0 && (
                      <button type="button" className={smallButton} onClick={() => setOpen({ captain, what: 'cash_received' })}>
                        Cash received
                      </button>
                    )}
                    {earningOf(captain) > 0 && (
                      <button type="button" className={smallButton} onClick={() => setOpen({ captain, what: 'paid' })}>
                        Pay
                      </button>
                    )}
                    <button type="button" className={smallButton} onClick={() => setOpen({ captain, what: 'history' })}>
                      History
                    </button>
                  </span>,
                ],
              }))}
            />
            {open &&
              (open.what === 'history' ? (
                <HistoryWindow captain={open.captain} onClose={() => setOpen(undefined)} />
              ) : (
                <MoneyWindow captain={open.captain} type={open.what} onClose={() => setOpen(undefined)} onSaved={state.reload} />
              ))}
          </div>
        )
      }}
    </LoadState>
  )
}

/* ---------- Withdrawal requests ---------- */

const fetchRequests = () => adminSession.request('/withdrawals', z.array(adminWithdrawalSchema))

export function CaptainWithdrawalsPage() {
  const state = useLoad(fetchRequests)
  const { run, busy, error } = useAction()
  const decide = (id: string, body: Decision) =>
    run(async () => {
      await adminSession.request(`/withdrawals/${id}/decision`, z.null(), { method: 'POST', body })
      await state.reload()
    })
  return (
    <LoadState {...state}>
      {(rows) => (
        <div className="space-y-3">
          <p className="text-sm text-slate-500">
            Send the money yourself first, then choose Approve. A rejected amount goes back to the wallet. Every look at this page is recorded, because it
            shows bank details.
          </p>
          <ActionError error={error} />
          <DataTable
            columns={['Asked', 'Captain', 'Amount', 'Pay to', 'Status', 'Action']}
            rows={rows.map(({ id, account, payTo, ...row }) => ({
              key: id,
              search: `${account.name} ${account.phone}`,
              cells: [
                dateTime(row.createdAt),
                <Two top={account.name} bottom={account.phone} />,
                rupees(row.amountPaise),
                payTo.type === 'upi' ? payTo.upiId : <Two top={`${payTo.name}, ${payTo.accountNumber}`} bottom={payTo.ifsc} />,
                <Two top={<Badge value={row.status} />} bottom={row.rejectionReason} />,
                row.status === 'pending' && <Decide busy={busy} onDecide={(answer) => void decide(id, answer)} />,
              ],
            }))}
          />
        </div>
      )}
    </LoadState>
  )
}

/* ---------- Rules ---------- */

const fetchRules = async () => (await fetchWallets()).rules

function RulesForm({ saved, onSaved }: { saved: CaptainRules; onSaved: (rules: CaptainRules) => void }) {
  const { run, busy, error } = useAction()
  const [limit, setLimit] = useState(inForm(saved.cashLimitPaise))
  const [least, setLeast] = useState(inForm(saved.minWithdrawalPaise))
  const [isSaved, setIsSaved] = useState(false)

  return (
    <form
      className="max-w-3xl space-y-4"
      onChange={() => setIsSaved(false)}
      onSubmit={(event) => {
        event.preventDefault()
        void run(async () => {
          const body = { cashLimitPaise: toPaise(limit), minWithdrawalPaise: toPaise(least) }
          onSaved(await adminSession.request('/captain-wallets/rules', captainRulesSchema, { method: 'PUT', body }))
          setIsSaved(true)
        })
      }}
    >
      <Panel title="Wallet rules" note="For every captain and every job.">
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <Field label="Cash limit (₹)" note="A captain who holds more cash than this gets no new jobs until they hand it in. 0 is no limit.">
            <input type="number" required min={0} max={100000} step={1} value={limit} onChange={(e) => setLimit(e.target.value)} className={box} />
          </Field>
          <Field label="Smallest withdrawal (₹)" note="A captain can ask for their earnings from this amount.">
            <input type="number" required min={1} max={100000} step={1} value={least} onChange={(e) => setLeast(e.target.value)} className={box} />
          </Field>
        </div>
      </Panel>
      <ActionError error={error} />
      <div className="flex items-center justify-end gap-3">
        {isSaved && (
          <span role="status" className="text-sm text-emerald-700">
            Saved.
          </span>
        )}
        <button type="submit" disabled={busy} className={button}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

export function CaptainWalletRulesPage() {
  const state = useLoad(fetchRules)
  return <LoadState {...state}>{(rules) => <RulesForm saved={rules} onSaved={state.setData} />}</LoadState>
}

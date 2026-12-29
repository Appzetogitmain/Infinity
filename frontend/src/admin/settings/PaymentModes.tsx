import { useState } from 'react'
import { Banknote, CreditCard, Wallet, type LucideIcon } from 'lucide-react'
import { type PaymentMode, type PaymentModes, paymentModesSchema } from '@shared/contracts/payment-modes'
import { ActionError, Switch, useAction } from '../look'
import { LoadState } from '../../shell/Page'
import { useLoad } from '../../shell/useLoad'
import { adminSession } from '../../shell/session'

const fetchModes = () => adminSession.request('/payment-modes', paymentModesSchema)

const rows: { mode: PaymentMode; name: string; note: string; icon: LucideIcon }[] = [
  { mode: 'online', name: 'Online payment (Razorpay)', note: 'UPI, cards and net banking.', icon: CreditCard },
  { mode: 'cash', name: 'Cash (COD)', note: 'Paid in person: on delivery, after a ride or at the place.', icon: Banknote },
  { mode: 'wallet', name: 'Wallet', note: 'The Infinity wallet of the customer.', icon: Wallet },
]

export function PaymentModesPage() {
  const state = useLoad(fetchModes)
  return <LoadState {...state}>{(modes) => <Modes loaded={modes} />}</LoadState>
}

function Modes({ loaded }: { loaded: PaymentModes }) {
  const [modes, setModes] = useState(loaded)
  const { run, busy, error } = useAction()
  const change = (mode: PaymentMode, on: boolean) =>
    run(async () => {
      setModes(await adminSession.request('/payment-modes', paymentModesSchema, { method: 'PUT', body: { ...modes, [mode]: on } }))
    })

  return (
    <div className="max-w-2xl space-y-4">
      <p className="text-sm text-slate-500">
        The ways customers can pay, in every service. A switch works at once. Orders already placed are not changed.
      </p>
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {rows.map(({ mode, name, note, icon: Icon }) => (
          <div key={mode} className="flex items-center gap-4 px-5 py-4">
            <Icon size={20} className="shrink-0 text-slate-400" />
            <div className="min-w-0 flex-1">
              <p className="text-sm text-slate-900">{name}</p>
              <p className="text-xs text-slate-500">{note}</p>
            </div>
            <span className="text-xs text-slate-500">{modes[mode] ? 'On' : 'Off'}</span>
            <Switch label={name} on={modes[mode]} disabled={busy} onChange={(on) => void change(mode, on)} />
          </div>
        ))}
      </div>
      {!modes.cash && !modes.wallet && (
        <p role="note" className="text-sm text-amber-700">
          Food orders take only Cash or Wallet. With both off, customers cannot order food.
        </p>
      )}
      <ActionError error={error} />
    </div>
  )
}

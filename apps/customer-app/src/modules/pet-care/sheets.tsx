import { useCallback, useState } from 'react'
import { View } from 'react-native'
import { incidentKinds, reviewInputSchema } from '@shared/contracts/pet-care'
import type { IncidentInput } from '@shared/contracts/pet-care'
import { walletSchema } from '@shared/contracts/payments'
import { z } from 'zod'
import { api } from '../../api'
import type { User } from '../../auth'
import { rupees } from '../../kit/format'
import { locate } from '../../kit/location'
import { allowedWay, payFromBalance, payOnline, usePaymentModes } from '../../kit/pay'
import { useLoad } from '../../kit/useLoad'
import { incidentWords } from './model'
import { Btn, Field, Line, Option, Pick, Sheet, Stars, Words, box, text } from './parts'
import { whyOf } from './why'

/* The sheets a booking, a walk and a stay have in common. */

type Money = {
  totalPaise: number; duePaise: number; paidOnlinePaise: number; paidCashPaise: number; refundPaise: number; canPayOnline: boolean
  paymentStatus: 'due' | 'paid' | 'not_needed'
}
/** What was paid and what is still to pay. */
export const MoneyLines = ({ money }: { money: Money }) => (
  <>
    <Line name="Total" strong value={rupees(money.totalPaise)} />
    {money.paidOnlinePaise > 0 && <Line name="Paid online" value={rupees(money.paidOnlinePaise)} />}
    {money.paidCashPaise > 0 && <Line name="Paid in cash" value={rupees(money.paidCashPaise)} />}
    {money.refundPaise > 0 && <Line name="Given back to your wallet" value={rupees(money.refundPaise)} />}
    {money.duePaise > 0 && <Line name="Still to pay" strong value={rupees(money.duePaise)} />}
  </>
)

/** Runs one request of a sheet and keeps its error. */
function useSend(onDone: () => Promise<unknown>, onClose: () => void) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const send = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      await onDone()
      onClose()
    } catch (e) {
      setError(whyOf(e))
      setBusy(false)
    }
  }
  return { busy, error, send, setError }
}
type Props = { onClose: () => void; onDone: () => Promise<unknown> }
const problem = (error: string) => (error ? <Words style={text.error}>{error}</Words> : null)

const fetchWallet = () => api('/wallet', walletSchema)
export function PaySheet({ orderId, duePaise, user, isOnlineOnly = false, onClose, onDone }: Props & { orderId: string; duePaise: number; user: User; isOnlineOnly?: boolean }) {
  const { data: wallet } = useLoad(fetchWallet)
  const balance = wallet?.balancePaise ?? 0
  const modes = usePaymentModes()
  const [chosen, setWay] = useState<'online' | 'wallet'>('online')
  const way = allowedWay(chosen, ['online', 'wallet'] as const, (one) => modes[one])
  const { busy, error, send } = useSend(onDone, onClose)
  const hasEnough = balance >= duePaise
  return (
    <Sheet
      footer={<Btn busy={busy} disabled={!modes[way]} label={`Pay ${rupees(duePaise)}`} onPress={() => void send(() => (way === 'wallet' ? payFromBalance(orderId) : payOnline(orderId, user.phone)))} />}
      onClose={onClose}
      title="How do you want to pay?"
    >
      {modes.online && <Option label="UPI, card or netbanking" on={way === 'online'} onPress={() => setWay('online')} role="radio" />}
      {modes.wallet && hasEnough && <Option label={`My wallet, it has ${rupees(balance)}`} on={way === 'wallet'} onPress={() => setWay('wallet')} role="radio" />}
      {!isOnlineOnly && modes.cash && <Words style={text.small}>You can also pay in cash when you meet.</Words>}
      {problem(error)}
    </Sheet>
  )
}

export function ReviewSheet({ path, name, onClose, onDone }: Props & { path: string; name: string }) {
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const { busy, error, send } = useSend(onDone, onClose)
  return (
    <Sheet
      footer={<Btn busy={busy} disabled={!rating} label="Send" onPress={() => void send(() => api(`${path}/review`, z.null(), { body: reviewInputSchema.parse({ comment, rating }), method: 'POST' }))} />}
      onClose={onClose}
      title={`How was ${name}?`}
    >
      <Stars onPick={setRating} size={34} value={rating} />
      <Field label="Tell others about it (optional)" maxLength={500} multiline onChangeText={setComment} value={comment} />
      {problem(error)}
    </Sheet>
  )
}

const kinds = incidentKinds.map((kind) => [kind, incidentWords[kind]] as const)
/** Calls our team. The place is sent when the phone knows it, but the report never waits long for it. */
export function ProblemSheet({ orderId, onClose, onDone }: Props & { orderId: string }) {
  const [kind, setKind] = useState<IncidentInput['kind']>()
  const [note, setNote] = useState('')
  const [isSent, setSent] = useState(false)
  const stay = useCallback(() => setSent(true), [])
  const { busy, error, send } = useSend(onDone, stay)
  const report = async () => {
    const place = await Promise.race([locate().catch(() => null), new Promise<null>((done) => setTimeout(() => done(null), 5_000))])
    await api('/pet-care/incidents', z.object({ id: z.uuid() }), { body: { kind, location: place, note, orderId }, method: 'POST' })
  }
  if (isSent) {
    return (
      <Sheet footer={<Btn label="Close" onPress={onClose} />} onClose={onClose} title="Our team has your report">
        <Words>We look at it at once and call you on your number.</Words>
      </Sheet>
    )
  }
  return (
    <Sheet footer={<Btn busy={busy} disabled={!kind} label="Send to our team" onPress={() => void send(report)} tone="danger" />} onClose={onClose} title="What happened?">
      <Pick label="Kind of problem" onPick={setKind} options={kinds} value={kind} />
      <Field label="What our team should know" maxLength={1000} multiline onChangeText={setNote} value={note} />
      {problem(error)}
    </Sheet>
  )
}

/** Says what comes back before it asks for the reason. */
export const CancelNote = ({ paidPaise, refundPaise }: { paidPaise: number; refundPaise: number }) =>
  paidPaise > 0 ? (
    <View style={box.card}>
      <Words>If you cancel now, {rupees(refundPaise)} of the {rupees(paidPaise)} you paid goes back to your wallet.</Words>
    </View>
  ) : null
export const cancelReasons = ['My plans changed', 'My pet is better', 'I found someone else', 'I booked by mistake', 'Another reason'] as const

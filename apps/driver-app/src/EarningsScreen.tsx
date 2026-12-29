import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { MIN_WITHDRAWAL_PAISE, payToSchema, walletSchema, withdrawSchema } from '@shared/contracts/payments'
import type { WalletDto } from '@shared/contracts/payments'
import { api } from './api'
import { toHandIn } from './delivery/model'
import type { DeliveryMoney } from './delivery/useDeliveryMoney'
import { rupees, showDate, toPaise } from './format'
import type { Mode } from './mode'
import { icons } from './modules/mobility/icons'
import { Chip, Chips, Page, Problem, SmallButton, State, Words, styles as shared } from './parts'
import { addMoney } from './pay'
import { Button, Card, Field, Label, color } from './ui'
import { useAction, useLoad } from './useLoad'
import type { Earnings } from './useEarnings'

const fetchWallet = () => api('/wallet', walletSchema)

const kinds: Record<string, string> = {
  adjustment: 'Changed by our team',
  payment: 'Paid',
  referral: 'Reward for an invite',
  refund: 'Money back',
  'ride.cash': 'Our share of a cash trip',
  'ride.online': 'Trip paid online',
  topup: 'Money added',
  withdrawal: 'Sent to your bank',
  'withdrawal.returned': 'Withdrawal refused',
}
const states = { paid: 'Sent', pending: 'We are working on it', rejected: 'Refused' }

/** What the driver earned, the balance, and getting it paid out. */
export function EarningsScreen({
  mode,
  earnings,
  parcels,
  deliveries,
  phone,
}: {
  mode: Mode
  /** Of the chosen half: rides, or parcels and orders of food, grocery, beauty and laundry together. */
  earnings: Earnings | undefined
  parcels: Earnings | undefined
  deliveries: DeliveryMoney
  phone: string
}) {
  const { data: wallet, error, reload } = useLoad(fetchWallet)
  const { reload: reloadDeliveries } = deliveries
  useEffect(() => void reloadDeliveries(), [reloadDeliveries])
  const [form, setForm] = useState<'withdraw' | 'add'>()
  const done = async () => {
    setForm(undefined)
    await reload()
  }
  return (
    <Page onRefresh={() => Promise.all([reload(), reloadDeliveries()])} subtitle="What you earn and receive" title="Earnings">
      <Card>
        <View style={shared.line}>
          <Sum label="Today" {...(earnings?.today ?? none)} />
          <Sum label="Last 7 days" {...(earnings?.week ?? none)} />
        </View>
        {mode === 'delivery' && (
          <>
            <Split label="Food, grocery, beauty, laundry" today={deliveries.data?.pay.today ?? none} week={deliveries.data?.pay.week ?? none} />
            <Split label="Parcels" today={parcels?.today ?? none} week={parcels?.week ?? none} />
          </>
        )}
      </Card>
      {mode === 'delivery' && <Problem text={deliveries.error} />}
      {mode === 'delivery' && deliveries.data && deliveries.data.cash.week.paise > 0 && <Cash {...deliveries.data} />}
      {!wallet && <State error={error} onRetry={() => void reload()} />}
      {wallet && (
        <>
          <Card>
            <View>
              <Label style={shared.muted}>{wallet.balancePaise < 0 ? 'You owe us from cash trips' : 'Your balance'}</Label>
              <Label style={[shared.big, wallet.balancePaise < 0 && styles.owed]}>{rupees(Math.abs(wallet.balancePaise))}</Label>
            </View>
            <Words style={shared.muted}>
              {mode === 'rides' ? 'Settles the cash and online payments of your trips.' : 'For parcels and rides. Food, grocery, beauty and laundry pay and cash are not part of it.'}
            </Words>
            {form === undefined && (
              <View style={styles.buttons}>
                {wallet.balancePaise >= MIN_WITHDRAWAL_PAISE && (
                  <SmallButton icon={icons.money} label="Send to my bank" onPress={() => setForm('withdraw')} />
                )}
                <SmallButton icon={icons.plus} label="Add money" onPress={() => setForm('add')} />
              </View>
            )}
            {wallet.balancePaise >= 0 && wallet.balancePaise < MIN_WITHDRAWAL_PAISE && (
              <Label style={shared.muted}>You can withdraw from {rupees(MIN_WITHDRAWAL_PAISE)}.</Label>
            )}
          </Card>
          {form === 'withdraw' && <WithdrawForm onClose={() => setForm(undefined)} onDone={done} wallet={wallet} />}
          {form === 'add' && <AddForm onClose={() => setForm(undefined)} onDone={done} owedPaise={Math.max(0, -wallet.balancePaise)} phone={phone} />}
          {wallet.withdrawals.length > 0 && (
            <Card title="Withdrawals">
              {wallet.withdrawals.map((row) => (
                <Line amountPaise={row.amountPaise} date={row.createdAt} key={row.id} note={row.rejectionReason} title={states[row.status]} />
              ))}
            </Card>
          )}
          {wallet.entries.length > 0 && (
            <Card title="Balance history">
              {wallet.entries.map((row) => (
                <Line amountPaise={row.amountPaise} date={row.createdAt} key={row.id} note={row.note} title={kinds[row.kind] ?? 'Changed'} />
              ))}
            </Card>
          )}
        </>
      )}
    </Page>
  )
}

const none = { count: 0, paise: 0 }
function Sum({ label, paise, count }: { label: string; paise: number; count: number }) {
  return (
    <View accessible style={shared.fill}>
      <Label style={shared.muted}>{label}</Label>
      <Label style={styles.sum}>{rupees(paise)}</Label>
      <Label style={shared.muted}>
        {count} {count === 1 ? 'job' : 'jobs'}
      </Label>
    </View>
  )
}

function Split({ label, today, week }: { label: string; today: { paise: number }; week: { paise: number } }) {
  return (
    <View accessible style={shared.line}>
      <Label style={[styles.title, shared.fill]}>{label}</Label>
      <Label style={shared.muted}>Today {rupees(today.paise)}</Label>
      <Label style={shared.muted}>7 days {rupees(week.paise)}</Label>
    </View>
  )
}

/** The cash of deliveries stays with the driver until it is handed in. Their pay comes out of it. */
function Cash({ cash, pay }: NonNullable<DeliveryMoney['data']>) {
  return (
    <Card title="Delivery cash">
      {(['today', 'week'] as const).map((time) => {
        const due = toHandIn(cash[time].paise, pay[time].paise)
        return (
          <View accessible key={time} style={shared.line}>
            <View style={shared.fill}>
              <Label style={styles.title}>{time === 'today' ? 'Today' : 'Last 7 days'}</Label>
              <Label style={shared.muted}>
                Cash {rupees(cash[time].paise)}, your pay {rupees(pay[time].paise)}
              </Label>
            </View>
            <View style={styles.due}>
              <Label style={shared.muted}>{due < 0 ? 'We owe you' : 'To hand in'}</Label>
              <Label style={shared.strong}>{rupees(Math.abs(due))}</Label>
            </View>
          </View>
        )
      })}
      <Words style={shared.muted}>Money you already handed in is not taken off here.</Words>
    </Card>
  )
}

function Line({ title, note, date, amountPaise }: { title: string; note: string; date: string; amountPaise: number }) {
  return (
    <View accessible style={shared.line}>
      <View style={shared.fill}>
        <Label style={styles.title}>{title}</Label>
        <Label style={shared.muted}>{[showDate(date), note].filter(Boolean).join('. ')}</Label>
      </View>
      <Label style={shared.strong}>{rupees(amountPaise)}</Label>
    </View>
  )
}

function WithdrawForm({ wallet, onClose, onDone }: { wallet: WalletDto; onClose: () => void; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction()
  const [type, setType] = useState<'upi' | 'bank'>('upi')
  const [form, setForm] = useState({
    accountNumber: '',
    amount: String(Math.floor(wallet.balancePaise / 100)),
    ifsc: '',
    name: '',
    upiId: '',
  })
  const set = (field: keyof typeof form) => (text: string) => setForm({ ...form, [field]: text })
  const { amount, ...details } = form
  const amountPaise = toPaise(amount)
  const send = () =>
    run(async () => {
      const input = withdrawSchema.safeParse({ amountPaise, payTo: { ...details, type } })
      if (!input.success) throw new Error(input.error.issues[0]?.message)
      await api('/wallet/withdrawals', walletSchema, { body: input.data, method: 'POST' })
      await onDone()
    })
  const isValid = (field: 'upiId' | 'accountNumber' | 'ifsc' | 'name') => {
    const result = payToSchema.safeParse({ ...details, type })
    return form[field] !== '' && (result.success || !result.error.issues.some((issue) => issue.path[0] === field))
  }
  return (
    <Card title="Send to my bank">
      <Field keyboardType="decimal-pad" label="Amount" onChangeText={set('amount')} prefix="₹" valid={amountPaise >= MIN_WITHDRAWAL_PAISE && amountPaise <= wallet.balancePaise} value={amount} />
      <Chips>
        <Chip chosen={type === 'upi'} label="UPI" onPress={() => setType('upi')} />
        <Chip chosen={type === 'bank'} label="Bank account" onPress={() => setType('bank')} />
      </Chips>
      {type === 'upi' ? (
        <Field autoCapitalize="none" autoCorrect={false} keyboardType="email-address" label="UPI ID" onChangeText={set('upiId')} placeholder="name@bank" valid={isValid('upiId')} value={form.upiId} />
      ) : (
        <>
          <Field autoCapitalize="words" label="Account name" onChangeText={set('name')} valid={isValid('name')} value={form.name} />
          <Field keyboardType="number-pad" label="Account number" onChangeText={set('accountNumber')} valid={isValid('accountNumber')} value={form.accountNumber} />
          <Field autoCapitalize="characters" autoCorrect={false} label="IFSC code" onChangeText={set('ifsc')} valid={isValid('ifsc')} value={form.ifsc} />
        </>
      )}
      <Words>Our team checks it and sends the money.</Words>
      <Problem text={error} />
      <Button busy={busy} label="Ask for the money" onPress={() => void send()} />
      <SmallButton label="Not now" onPress={onClose} />
    </Card>
  )
}

function AddForm({ owedPaise, phone, onClose, onDone }: { owedPaise: number; phone: string; onClose: () => void; onDone: () => Promise<void> }) {
  const { busy, error, run } = useAction()
  const [amount, setAmount] = useState(owedPaise ? String(Math.ceil(owedPaise / 100)) : '')
  const amountPaise = toPaise(amount)
  return (
    <Card title="Add money">
      <Field keyboardType="number-pad" label="Amount" onChangeText={setAmount} prefix="₹" valid={amountPaise >= 1_000} value={amount} />
      <Problem text={error} />
      <Button
        busy={busy}
        disabled={amountPaise < 1_000}
        label={`Pay ${rupees(amountPaise)}`}
        onPress={() =>
          void run(async () => {
            await addMoney(amountPaise, phone)
            await onDone()
          })
        }
      />
      <SmallButton label="Not now" onPress={onClose} />
    </Card>
  )
}

const styles = StyleSheet.create({
  sum: { color: color.text, fontSize: 22, fontWeight: '700' },
  title: { color: color.text, fontSize: 15, fontWeight: '600' },
  owed: { color: color.error },
  due: { alignItems: 'flex-end' },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
})

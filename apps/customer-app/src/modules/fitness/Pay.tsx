import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { walletSchema } from '@shared/contracts/payments'
import { CAUTION } from '@shared/contracts/fitness'
import { api } from '../../api'
import { rupees } from '../../kit/format'
import { allowedWay, payFromBalance, payOnline, usePaymentModes } from '../../kit/pay'
import { messageOf, useLoad } from '../../kit/useLoad'
import { Label } from '../../ui'
import { timeLeft } from './model'
import { Btn, Option, text, v, Words } from './parts'
import { useFitness } from './store'

/** The health note. Nothing can be bought until it is ticked. We keep no health answers. */
export const Caution = ({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) => (
  <View style={styles.caution}>
    <Words style={text.small}>{CAUTION}</Words>
    <Option label="I have read this" on={on} onPress={() => onChange(!on)} role="checkbox" />
  </View>
)

/** Counts down to a deadline, once a second. '' when it is over. */
export function useTimeLeft(iso: string | null) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!iso) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [iso])
  return iso ? timeLeft(iso, now) : ''
}

const fetchWallet = () => api('/wallet', walletSchema)

/** Pays a booking or a membership that is held, online or from the balance. */
export function PayCard({ id, totalPaise, deadlineAt, onPaid }: { id: string; totalPaise: number; deadlineAt: string | null; onPaid: () => Promise<unknown> }) {
  const { user } = useFitness()
  const left = useTimeLeft(deadlineAt)
  const { data: wallet } = useLoad(fetchWallet)
  const modes = usePaymentModes()
  const [chosen, setWay] = useState<'online' | 'balance'>('online')
  const way = allowedWay(chosen, ['online', 'balance'] as const, (one) => modes[one === 'balance' ? 'wallet' : 'online'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasBalance = (wallet?.balancePaise ?? 0) >= totalPaise

  const pay = useCallback(async () => {
    setBusy(true)
    setError('')
    try {
      if (way === 'balance') await payFromBalance(id)
      else await payOnline(id, user.phone)
    } catch (e) {
      setError(messageOf(e))
    }
    // Also after a problem: the payment may have reached the server.
    await onPaid()
    setBusy(false)
  }, [id, onPaid, user.phone, way])

  if (!left) return <Words style={text.error}>The time to pay is over. Please book again.</Words>
  return (
    <View style={styles.pay}>
      <Label style={text.strong}>Pay within {left} to keep it</Label>
      {modes.online && <Option label="UPI, card or net banking" on={way === 'online'} onPress={() => setWay('online')} role="radio" />}
      {modes.wallet && hasBalance && (
        <Option label="Infinity balance" on={way === 'balance'} onPress={() => setWay('balance')} price={rupees(wallet!.balancePaise)} role="radio" />
      )}
      {error !== '' && <Words style={text.error}>{error}</Words>}
      {modes.online || (modes.wallet && hasBalance) ? (
        <Btn busy={busy} label={`Pay ${rupees(totalPaise)}`} onPress={() => void pay()} />
      ) : (
        <Words style={text.error}>Paying in the app is not possible right now.</Words>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  caution: { backgroundColor: v.tint, borderRadius: 16, gap: 4, paddingHorizontal: 14, paddingTop: 12 },
  pay: { gap: 8 },
})

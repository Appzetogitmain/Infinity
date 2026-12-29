import { useCallback, useEffect, useState } from 'react'
import { Linking, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { rentalSchema } from '@shared/contracts/mobility'
import type { RentalDto } from '@shared/contracts/mobility'
import { api } from '../../api'
import { Button, Icon, Label, color, themed } from '../../ui'
import { VehiclePhoto, rentalSteps, stepOf } from './Rental'
import { Summary } from './Steps'
import { useBalance } from './booking'
import { locate } from './location'
import { rentalWords, rupees, showDate } from './model'
import { Bill, Failed, Header, Loading, Row, Sheet, Side, Words, box, icons, text } from './parts'
import { payFromBalance, payOnline } from './pay'
import { useTaxi } from './store'
import { useAction, useLoad } from './useLoad'
import { usePaymentModes } from '../../kit/pay'

const SHARE_MS = 30_000

/** One rental: paying, the way to the store, bringing it back. */
export function RentalPage({ id }: { id: string }) {
  const { back } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const load = useCallback(() => api(`/mobility/rentals/${id}`, rentalSchema), [id])
  const { data: rental, error, reload } = useLoad(load, 20_000)
  return (
    <>
      <Header onBack={back} title={rental?.vehicle ?? 'Your rental'} />
      {rental ? (
        <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}>
          <Details reload={reload} rental={rental} />
        </ScrollView>
      ) : error ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : (
        <Loading />
      )}
    </>
  )
}

/** While the vehicle is out, the store sees where this phone is. Returns what to tell the customer. */
function useSharedPlace(id: string, isOut: boolean) {
  const [isShared, setIsShared] = useState<boolean>()
  useEffect(() => {
    if (!isOut) return
    let isOpen = true
    const share = async () => {
      try {
        await api(`/mobility/rentals/${id}/location`, z.unknown(), { body: await locate(), method: 'POST' })
        if (isOpen) setIsShared(true)
      } catch {
        if (isOpen) setIsShared(false)
      }
    }
    void share()
    const timer = setInterval(() => void share(), SHARE_MS)
    return () => {
      isOpen = false
      clearInterval(timer)
    }
  }, [id, isOut])
  if (!isOut || isShared === undefined) return ''
  return isShared ? 'While this page is open, the store sees where the vehicle is.' : 'Turn on location so the store can see where the vehicle is.'
}

function Details({ rental, reload }: { rental: RentalDto; reload: () => Promise<void> }) {
  const { user } = useTaxi()
  const balancePaise = useBalance() ?? 0
  const { busy, error, run } = useAction()
  const modes = usePaymentModes()
  const [asks, setAsks] = useState<'cancel' | 'end'>()
  const { bill, store, duePaise, status } = rental
  const isOut = status === 'handed_over' || status === 'end_requested'
  const sharing = useSharedPlace(rental.id, isOut)
  const act = (action: () => Promise<unknown>) =>
    run(async () => {
      try {
        await action()
      } finally {
        await reload()
      }
    })
  const post = (path: string, body = {}) => {
    setAsks(undefined)
    void act(() => api(`/mobility/rentals/${rental.id}/${path}`, rentalSchema, { body, method: 'POST' }))
  }
  const booked = rental.estimatePaise || rental.package.pricePaise
  return (
    <>
      <View style={box.row}>
        <VehiclePhoto url={rental.imageUrl} />
        <View accessibilityLiveRegion="polite" style={box.fill}>
          <Words style={text.title}>{rentalWords[status]}</Words>
          {rental.cancelReason !== '' && <Words>{rental.cancelReason}</Words>}
          {rental.refundPaise > 0 && <Words>{rupees(rental.refundPaise)} went back to your wallet.</Words>}
        </View>
      </View>
      {status !== 'cancelled' && <Progress step={stepOf(rental)} />}
      {sharing !== '' && (
        <View style={box.row}>
          <Icon size={18} source={icons.locate} tint={color.brand} />
          <Words style={box.fill}>{sharing}</Words>
        </View>
      )}
      {error !== '' && <Words style={text.error}>{error}</Words>}
      {duePaise > 0 && (
        <View style={[box.card, styles.due]}>
          <Words style={text.strong}>{status === 'completed' ? 'Open amount' : 'Pay the advance to keep this vehicle'}</Words>
          {/* An amount still open after the trip can always be paid, whatever the admin switched off. */}
          {(modes.online || status === 'completed') && (
            <Button busy={busy} label={`Pay ${rupees(duePaise)}`} onPress={() => void act(() => payOnline(rental.id, user.phone))} />
          )}
          {(modes.wallet || status === 'completed') && balancePaise >= duePaise && (
            <Row body={`You have ${rupees(balancePaise)}`} icon={icons.wallet} onPress={() => !busy && void act(() => payFromBalance(rental.id))} title="Pay from my wallet" />
          )}
          {modes.cash && <Words>You can also pay in cash at the store.</Words>}
        </View>
      )}
      <Summary
        lines={[
          ['Package', rental.package.label],
          ['Pickup', showDate(rental.pickupAt)],
          ['Return', showDate(rental.returnAt)],
          ['Plate', rental.registrationNumber],
          ['Meter', rental.meterStart === null ? '' : `${rental.meterStart} km at the start${rental.meterEnd === null ? '' : `, ${rental.meterEnd} km at the end`}`],
          ['Paid', rental.paidPaise ? rupees(rental.paidPaise) : ''],
        ]}
      />
      <Row
        body={store.address}
        icon={icons.map}
        onPress={() => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${store.latitude},${store.longitude}`)}
        title={`Way to ${store.name}`}
      />
      <Row icon={icons.phone} onPress={() => void Linking.openURL(`tel:+91${store.phone}`)} title="Call the store" />
      <Bill
        lines={
          bill
            ? [
                [rental.package.label, bill.packagePaise],
                [`${bill.extraHours} extra hours`, bill.extraHoursPaise],
                [`${bill.extraKm} extra km`, bill.extraKmPaise],
              ]
            : [
                [rental.package.label, rental.package.pricePaise],
                ['Extra hours', booked - rental.package.pricePaise],
              ]
        }
        total={bill ? 'Total' : 'Expected total'}
        totalPaise={bill?.totalPaise ?? booked}
      />
      {status === 'handed_over' && <Button busy={busy} icon={icons.check} label="End rental" onPress={() => setAsks('end')} />}
      {status === 'end_requested' && <Words>Bring the vehicle to {store.name}. They note the meter and close the rental.</Words>}
      {rental.cancelRefundPaise !== null && (
        <View style={box.row}>
          <Side icon={icons.close} label="Cancel rental" onPress={() => setAsks('cancel')} tint={color.red} />
        </View>
      )}
      {asks === 'end' && (
        <Sheet onClose={() => setAsks(undefined)} title="End this rental?">
          <Words>The store works out the final price from the hours and km when you bring the vehicle back.</Words>
          <Button icon={icons.check} label="Yes, I am bringing it back" onPress={() => post('end')} />
        </Sheet>
      )}
      {asks === 'cancel' && rental.cancelRefundPaise !== null && (
        <Sheet onClose={() => setAsks(undefined)} title="Cancel this rental?">
          <Words>
            {rental.paidPaise ? `${rupees(rental.cancelRefundPaise)} of ${rupees(rental.paidPaise)} goes back to your wallet.` : 'You have not paid anything yet.'}
          </Words>
          <Button icon={icons.check} label="Yes, cancel it" onPress={() => post('cancel', { reason: 'Cancelled by the customer' })} />
        </Sheet>
      )}
    </>
  )
}

const Progress = ({ step }: { step: number }) => (
  <View accessibilityLabel={`Step ${step + 1} of ${rentalSteps.length}: ${rentalSteps[step]}`} accessible style={styles.steps}>
    {rentalSteps.map((name, i) => (
      <View key={name} style={styles.step}>
        <View style={[styles.bar, i <= step && styles.barOn]} />
        <Label style={[styles.name, i <= step && styles.nameOn]}>{name}</Label>
      </View>
    ))}
  </View>
)

const styles = themed(() => ({
  due: { borderColor: color.brand, borderWidth: 1.5 },
  steps: { flexDirection: 'row', gap: 6 },
  step: { flex: 1, gap: 5 },
  bar: { backgroundColor: color.line, borderRadius: 3, height: 5 },
  barOn: { backgroundColor: color.brand },
  name: { color: color.textMuted, fontSize: 11.5, fontWeight: '600' },
  nameOn: { color: color.text },
}))

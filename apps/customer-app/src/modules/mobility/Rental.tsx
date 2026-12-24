import { useCallback, useState } from 'react'
import { Linking, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { rentalChoicesSchema, rentalQuoteSchema, rentalSchema } from '@shared/contracts/mobility'
import type { RentalDto, RentalVehicleDto } from '@shared/contracts/mobility'
import { walletSchema } from '@shared/contracts/payments'
import { api } from '../../api'
import { Button, Label } from '../../ui'
import { WhenSheet } from './When'
import { rentalWords, rupees, showDate, soonest } from './model'
import { Bill, Chip, Failed, Field, Footer, Header, Loading, Notice, Row, Sheet, Words, box, icons, text, useBack } from './parts'
import { payFromBalance, payOnline } from './pay'
import { newKey, useTaxi } from './store'
import { useAction, useLoad } from './useLoad'

type Choices = z.infer<typeof rentalChoicesSchema>
const quotesSchema = z.array(rentalQuoteSchema)
const fetchChoices = () => api('/mobility/rental/choices', rentalChoicesSchema)
const fetchQuotes = () => api('/mobility/rental/quotes', quotesSchema)
const fetchWallet = () => api('/wallet', walletSchema)
const DAY = 86_400_000

/** Cars to drive yourself, picked up at a store. */
export function Rent() {
  const { back } = useTaxi()
  const { data: choices, error, reload } = useLoad(fetchChoices)
  const [vehicle, setVehicle] = useState<RentalVehicleDto>()
  const [isAsking, setIsAsking] = useState(false)
  if (vehicle && choices) return <BookRental onBack={() => setVehicle(undefined)} stores={choices.stores} vehicle={vehicle} />
  return (
    <>
      <Header onBack={back} title="Rent a car" />
      <ScrollView contentContainerStyle={box.content}>
        <Words>You drive yourself. Bring your driving licence to the store.</Words>
        {!choices && (error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />)}
        {choices?.vehicles.length === 0 && <Notice icon={icons.key} title="No cars to rent right now" />}
        {choices?.vehicles.map((one) => (
          <Row
            body={`${one.seats} seats${one.description ? `. ${one.description}` : ''}`}
            icon={icons.car}
            key={one.id}
            onPress={() => setVehicle(one)}
            right={`From ${rupees(Math.min(...one.packages.map((p) => p.pricePaise)))}`}
            title={one.name}
          />
        ))}
        <Row body="Several cars, a van or many days" icon={icons.chat} onPress={() => setIsAsking(true)} title="Ask for your own price" />
        {isAsking ? <Quotes onClose={() => setIsAsking(false)} /> : null}
      </ScrollView>
    </>
  )
}

function BookRental({ vehicle, stores, onBack }: { vehicle: RentalVehicleDto; stores: Choices['stores']; onBack: () => void }) {
  const { reset } = useTaxi()
  useBack(onBack)
  const own = stores.filter(({ id }) => vehicle.storeIds.includes(id))
  const [storeId, setStoreId] = useState(own[0]?.id)
  const [packageId, setPackageId] = useState(vehicle.packages[0]?.id)
  const [pickupAt, setPickupAt] = useState(() => soonest(120))
  const [isChoosing, setIsChoosing] = useState(false)
  const [key] = useState(newKey)
  const { busy, error, run } = useAction()
  const chosen = vehicle.packages.find(({ id }) => id === packageId)
  const book = () =>
    run(async () => {
      const rental = await api('/mobility/rentals', rentalSchema, {
        body: { expectedTotalPaise: chosen?.pricePaise, packageId, pickupAt: pickupAt.toISOString(), storeId, vehicleId: vehicle.id },
        headers: { 'Idempotency-Key': key },
        method: 'POST',
      })
      reset({ id: rental.id, name: 'rental' })
    })
  const advance = Math.round(((chosen?.pricePaise ?? 0) * vehicle.advanceBps) / 10_000)
  return (
    <>
      <Header onBack={onBack} title={vehicle.name} />
      <ScrollView contentContainerStyle={box.content}>
        <Label style={text.strong}>How long?</Label>
        {vehicle.packages.map((one) => (
          <Row
            body={[
              one.includedKm ? `${one.includedKm} km included` : 'No limit on km',
              one.extraHourPaise ? `${rupees(one.extraHourPaise)} for each extra hour` : '',
              one.includedKm && one.extraKmPaise ? `${rupees(one.extraKmPaise)} for each extra km` : '',
            ].filter(Boolean).join(', ')}
            key={one.id}
            on={one.id === packageId}
            onPress={() => setPackageId(one.id)}
            right={rupees(one.pricePaise)}
            role="radio"
            title={one.label}
          />
        ))}
        <Label style={text.strong}>Where?</Label>
        {own.map((store) => (
          <Row body={store.address} icon={icons.pin} key={store.id} on={store.id === storeId} onPress={() => setStoreId(store.id)} role="radio" title={store.name} />
        ))}
        <Row body={showDate(pickupAt)} icon={icons.calendar} onPress={() => setIsChoosing(true)} title="Pick up" />
        <Words>
          Cancelling is free until {vehicle.freeCancelHours} hours before the pickup. After that it costs {vehicle.cancelFeeBps / 100}% of what you paid.
        </Words>
      </ScrollView>
      <Footer error={error}>
        {advance > 0 && <Words>{rupees(advance)} is paid now, the rest when you bring the car back.</Words>}
        <Button busy={busy} disabled={!chosen || !storeId} label={`Book · ${rupees(chosen?.pricePaise ?? 0)}`} onPress={() => void book()} />
      </Footer>
      {isChoosing && <WhenSheet days={29} earliest={soonest(60)} onClose={() => setIsChoosing(false)} onPick={setPickupAt} title="Pick up" value={pickupAt} />}
    </>
  )
}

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
          <RentalDetails reload={reload} rental={rental} />
        </ScrollView>
      ) : error ? (
        <Failed error={error} onRetry={() => void reload()} />
      ) : (
        <Loading />
      )}
    </>
  )
}

function RentalDetails({ rental, reload }: { rental: RentalDto; reload: () => Promise<void> }) {
  const { user } = useTaxi()
  const { data: wallet } = useLoad(fetchWallet)
  const { busy, error, run } = useAction()
  const [isCancelling, setIsCancelling] = useState(false)
  const { bill, store, duePaise } = rental
  const act = (action: () => Promise<unknown>) =>
    run(async () => {
      try {
        await action()
      } finally {
        await reload()
      }
    })
  const post = (path: string, body = {}) => act(() => api(`/mobility/rentals/${rental.id}/${path}`, rentalSchema, { body, method: 'POST' }))
  return (
    <>
      <View accessibilityLiveRegion="polite">
        <Words style={text.title}>{rentalWords[rental.status]}</Words>
        {rental.cancelReason !== '' && <Words>{rental.cancelReason}</Words>}
        {rental.refundPaise > 0 && <Words>{rupees(rental.refundPaise)} went back to your balance.</Words>}
      </View>
      {error !== '' && <Words style={text.error}>{error}</Words>}
      {duePaise > 0 && (
        <View style={box.card}>
          <Words style={text.strong}>{rental.status === 'pending' ? 'Pay the advance to keep this car' : 'Open amount'}</Words>
          <Button busy={busy} label={`Pay ${rupees(duePaise)}`} onPress={() => void act(() => payOnline(rental.id, user.phone))} />
          {wallet && wallet.balancePaise >= duePaise && (
            <Row body={`You have ${rupees(wallet.balancePaise)}`} icon={icons.wallet} onPress={() => !busy && void act(() => payFromBalance(rental.id))} title="Pay from my balance" />
          )}
          <Words>You can also pay in cash at the store.</Words>
        </View>
      )}
      <View style={box.card}>
        <Words style={text.strong}>{rental.package.label}</Words>
        <Words>Pick up {showDate(rental.pickupAt)}</Words>
        <Words>Bring back {showDate(rental.returnAt)}</Words>
        {rental.registrationNumber !== '' && <Words>Number plate {rental.registrationNumber}</Words>}
      </View>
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
            : [[rental.package.label, rental.package.pricePaise]]
        }
        totalPaise={bill?.totalPaise ?? rental.package.pricePaise}
      />
      <Words>Paid so far: {rupees(rental.paidPaise)}</Words>
      {rental.status === 'handed_over' && <Button busy={busy} icon={icons.check} label="I want to bring it back" onPress={() => void post('end')} />}
      {rental.cancelRefundPaise !== null && <Row icon={icons.close} onPress={() => setIsCancelling(true)} title="Cancel this rental" />}
      {isCancelling && rental.cancelRefundPaise !== null && (
        <Sheet onClose={() => setIsCancelling(false)} title="Cancel this rental?">
          <Words>
            {rental.paidPaise ? `${rupees(rental.cancelRefundPaise)} of ${rupees(rental.paidPaise)} goes back to your balance.` : 'You have not paid anything yet.'}
          </Words>
          <Button
            icon={icons.check}
            label="Yes, cancel it"
            onPress={() => {
              setIsCancelling(false)
              void post('cancel', { reason: 'Cancelled by the customer' })
            }}
          />
        </Sheet>
      )}
    </>
  )
}

/** A price for something that is not in the list. */
function Quotes({ onClose }: { onClose: () => void }) {
  const { data: quotes, reload } = useLoad(fetchQuotes)
  const { busy, error, run } = useAction()
  const [details, setDetails] = useState('')
  const [days, setDays] = useState(1)
  const [pickupAt, setPickupAt] = useState(() => soonest(24 * 60))
  const [isChoosing, setIsChoosing] = useState(false)
  const ask = async () => {
    const body = { details, pickupAt: pickupAt.toISOString(), returnAt: new Date(pickupAt.getTime() + days * DAY).toISOString() }
    if (await run(() => api('/mobility/rental/quotes', z.unknown(), { body, method: 'POST' }))) {
      setDetails('')
      await reload()
    }
  }
  if (isChoosing) return <WhenSheet days={29} earliest={soonest(24 * 60)} onClose={() => setIsChoosing(false)} onPick={setPickupAt} title="From when?" value={pickupAt} />
  return (
    <Sheet onClose={onClose} title="Ask for a price">
      <Field label="What do you need?" maxLength={1000} multiline onChangeText={setDetails} placeholder="A 12-seat van for a wedding" value={details} />
      <Row body={showDate(pickupAt)} icon={icons.calendar} onPress={() => setIsChoosing(true)} title="From" />
      <View style={[box.row, box.wrap]}>
        {[1, 2, 3, 5, 7, 14].map((count) => (
          <Chip key={count} label={count === 1 ? '1 day' : `${count} days`} on={count === days} onPress={() => setDays(count)} />
        ))}
      </View>
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Button busy={busy} disabled={details.trim().length < 10} icon={icons.send} label="Ask our team" onPress={() => void ask()} />
      {quotes?.map((quote) => (
        <View key={quote.id} style={box.card}>
          <Words style={text.strong}>{quote.status === 'quoted' ? `Our price: ${rupees(quote.quotedPaise)}` : quote.status === 'closed' ? 'Closed' : 'We are working on it'}</Words>
          <Words>{quote.details}</Words>
          {quote.note !== '' && <Words>{quote.note}</Words>}
        </View>
      ))}
    </Sheet>
  )
}


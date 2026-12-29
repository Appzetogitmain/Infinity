import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Image, Pressable, RefreshControl, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { z } from 'zod'
import { rentalChoicesSchema, rentalQuoteSchema, rentalSchema } from '@shared/contracts/mobility'
import type { RentalDto, RentalVehicleDto } from '@shared/contracts/mobility'
import { api, photoUrl } from '../../api'
import { toPhone } from '../../auth'
import { Button, Label, color, themed } from '../../ui'
import { payIcons } from './Checkout'
import { Counter, Section, Summary } from './Steps'
import { Slots } from './When'
import { useBalance } from './booking'
import { locate } from './location'
import { metresBetween } from './map'
import type { Point } from './map'
import { distance, rentalPrice, rentalWords, rupees, showDate, soonest } from './model'
import type { PayWay } from './model'
import { Chip, Choice, Failed, Field, Footer, Header, Notice, Row, Skeleton, Words, box, icons, text, useBack } from './parts'
import { payFromBalance, payOnline } from './pay'
import { newKey, useTaxi } from './store'
import { messageOf, useAction, useLoad } from './useLoad'
import { allowedWay, usePaymentModes } from '../../kit/pay'

type Choices = z.infer<typeof rentalChoicesSchema>
const rentalsSchema = z.array(rentalSchema)
const quotesSchema = z.array(rentalQuoteSchema)
const fetchChoices = () => api('/mobility/rental/choices', rentalChoicesSchema)
const fetchRentals = () => api('/mobility/rentals', rentalsSchema)
const fetchQuotes = () => api('/mobility/rental/quotes', quotesSchema)
const HOUR = 3_600_000
const MAX_DAYS = 30

/** The photo of the vehicle, or a car of our own. */
export const VehiclePhoto = ({ url }: { url: string }) => (
  <View style={styles.photo}>
    <Image
      resizeMode={url ? 'cover' : 'contain'}
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- React Native loads images with require()
      source={url ? { uri: photoUrl(url) } : (require('./images/vehicle-car.png') as number)}
      style={url ? styles.photoFull : styles.photoOwn}
    />
  </View>
)

/** Where the phone is, when it may be known. Only used to say how far the stores are. */
function usePlace() {
  const [at, setAt] = useState<Point>()
  useEffect(() => {
    let isOpen = true
    void locate()
      .then((point) => isOpen && setAt(point))
      .catch(() => {})
    return () => {
      isOpen = false
    }
  }, [])
  return at
}

/** Vehicles to drive yourself, picked up at a store. */
export function Rent({ isInFront }: { isInFront: boolean }) {
  const { back, open } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const at = usePlace()
  const { data: choices, error, reload } = useLoad(fetchChoices)
  const rentals = useLoad(fetchRentals, isInFront ? 30_000 : 0)
  const refresh = useAction()
  const [vehicle, setVehicle] = useState<RentalVehicleDto>()
  if (vehicle && choices) return <BookRental at={at} onBack={() => setVehicle(undefined)} stores={choices.stores} vehicle={vehicle} />
  const mine = rentals.data?.filter(({ status }) => status !== 'completed' && status !== 'cancelled') ?? []
  return (
    <>
      <Header onBack={back} title="Rent a vehicle" />
      <ScrollView
        contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]}
        refreshControl={
          <RefreshControl colors={[color.brand]} onRefresh={() => void refresh.run(() => Promise.all([reload(), rentals.reload()]))} refreshing={refresh.busy} tintColor={color.brand} />
        }
      >
        <Words>Drive it yourself. Pick it up from a store and bring your driving licence.</Words>
        {mine.length > 0 && (
          <Section title="Your rentals">
            {mine.map((rental) => (
              <Row
                body={`${rentalWords[rental.status]}\n${showDate(rental.pickupAt)}`}
                icon={icons.key}
                key={rental.id}
                on={rental.duePaise > 0 || rental.status === 'handed_over'}
                onPress={() => open({ id: rental.id, name: 'rental' })}
                right={rupees(rental.estimatePaise || rental.package.pricePaise)}
                title={rental.vehicle}
              />
            ))}
          </Section>
        )}
        <Section title="Vehicles">
          {!choices && (error ? <Failed error={error} onRetry={() => void reload()} /> : [0, 1, 2].map((i) => <Skeleton height={96} key={i} width="100%" />))}
          {choices?.vehicles.length === 0 && <Notice body="Please check again later." icon={icons.key} title="No vehicles to rent yet" />}
          {choices?.vehicles.map((one) => {
            const stores = choices.stores.filter(({ id }) => one.storeIds.includes(id))
            const nearest = at && stores.length ? Math.min(...stores.map((store) => metresBetween(at, store))) : undefined
            const cheapest = [...one.packages].sort((a, b) => a.pricePaise - b.pricePaise)[0]
            return (
              <Pressable
                accessibilityLabel={`${one.name}, ${one.seats} seats${cheapest ? `, from ${rupees(cheapest.pricePaise)}` : ''}`}
                accessibilityRole="button"
                key={one.id}
                onPress={() => setVehicle(one)}
                style={({ pressed }) => [box.card, box.row, pressed && styles.pressed]}
              >
                <VehiclePhoto url={one.imageUrl} />
                <View style={box.fill}>
                  <Label style={text.strong}>{one.name}</Label>
                  <Label style={text.small}>{one.seats} seats</Label>
                  <Label style={text.small}>
                    {stores.length} {stores.length === 1 ? 'store' : 'stores'}
                    {nearest === undefined ? '' : ` · nearest ${distance(nearest)}`}
                  </Label>
                </View>
                {cheapest && (
                  <View style={styles.from}>
                    <Label style={text.small}>from</Label>
                    <Label style={text.title}>{rupees(cheapest.pricePaise)}</Label>
                    <Label style={text.small}>{cheapest.hours} h</Label>
                  </View>
                )}
              </Pressable>
            )
          })}
        </Section>
        <Row
          body="A longer rental, a bigger group or a special vehicle: tell us and we send you a price."
          icon={icons.chat}
          onPress={() => open({ name: 'askRental' })}
          title="Need something else?"
        />
      </ScrollView>
    </>
  )
}

function BookRental({ vehicle, stores, at, onBack }: { vehicle: RentalVehicleDto; stores: Choices['stores']; at: Point | undefined; onBack: () => void }) {
  const { reset, say, user } = useTaxi()
  useBack(onBack)
  const own = stores.filter(({ id }) => vehicle.storeIds.includes(id))
  const [storeId, setStoreId] = useState(own[0]?.id)
  const [packageId, setPackageId] = useState(vehicle.packages[0]?.id)
  const [pickupAt, setPickupAt] = useState<Date>()
  const [wantedReturn, setReturnAt] = useState<Date>()
  const [chosenWay, setWay] = useState<PayWay>()
  const [key] = useState(newKey)
  const { busy, error, run } = useAction()
  const balancePaise = useBalance() ?? 0

  const chosen = vehicle.packages.find(({ id }) => id === packageId)
  const store = own.find(({ id }) => id === storeId)
  const packageEnd = pickupAt && chosen && new Date(pickupAt.getTime() + chosen.hours * HOUR)
  const returnAt = packageEnd && wantedReturn && wantedReturn > packageEnd ? wantedReturn : packageEnd
  const totalPaise = chosen && pickupAt && returnAt ? rentalPrice(chosen, pickupAt, returnAt) : (chosen?.pricePaise ?? 0)
  const advancePaise = Math.round(((chosen?.pricePaise ?? 0) * vehicle.advanceBps) / 10_000)
  const modes = usePaymentModes()
  const wanted = chosenWay === 'wallet' && balancePaise < advancePaise ? 'online' : (chosenWay ?? 'online')
  const way = allowedWay<PayWay>(wanted, ['online', 'wallet', 'cash'], (one) => modes[one])
  const missing = !chosen ? 'Choose a package.' : !store ? 'Choose a store.' : !pickupAt ? 'Choose the pickup time.' : ''
  // The days that are left for the return, when the package takes extra hours.
  const moreDays = chosen?.extraHourPaise ? Math.floor(MAX_DAYS - chosen.hours / 24) : 0

  const book = () =>
    run(async () => {
      const rental = await api('/mobility/rentals', rentalSchema, {
        body: {
          expectedTotalPaise: totalPaise,
          packageId,
          pickupAt: pickupAt?.toISOString(),
          returnAt: returnAt && packageEnd && returnAt > packageEnd ? returnAt.toISOString() : null,
          storeId,
          vehicleId: vehicle.id,
        },
        headers: { 'Idempotency-Key': key },
        method: 'POST',
      })
      if (advancePaise > 0 && way !== 'cash') {
        // The booking stays when the payment fails. Its page offers to pay again.
        await (way === 'wallet' ? payFromBalance(rental.id) : payOnline(rental.id, user.phone)).catch((e: unknown) => say(messageOf(e), false))
      }
      reset({ id: rental.id, name: 'rental' })
    })

  return (
    <>
      <Header onBack={onBack} title={vehicle.name} />
      <ScrollView contentContainerStyle={box.content} showsVerticalScrollIndicator={false}>
        <View style={box.row}>
          <VehiclePhoto url={vehicle.imageUrl} />
          <View style={box.fill}>
            <Label style={text.strong}>{vehicle.seats} seats</Label>
            {vehicle.description !== '' && <Words>{vehicle.description}</Words>}
          </View>
        </View>
        <Section title="Package">
          {vehicle.packages.map((one) => (
            <Row
              body={[
                `${one.hours} hours, ${one.includedKm ? `${one.includedKm} km included` : 'no limit on km'}`,
                one.extraHourPaise ? `${rupees(one.extraHourPaise)} for each extra hour` : '',
                one.includedKm && one.extraKmPaise ? `${rupees(one.extraKmPaise)} for each extra km` : '',
              ]
                .filter(Boolean)
                .join('\n')}
              key={one.id}
              on={one.id === packageId}
              onPress={() => setPackageId(one.id)}
              right={rupees(one.pricePaise)}
              role="radio"
              title={one.label}
            />
          ))}
        </Section>
        <Section title="Collect from">
          {own.map((one) => (
            <Row
              body={`${one.address}${at ? `\n${distance(metresBetween(at, one))} away` : ''}`}
              icon={icons.pin}
              key={one.id}
              on={one.id === storeId}
              onPress={() => setStoreId(one.id)}
              role="radio"
              title={one.name}
            />
          ))}
        </Section>
        <Section title="Pickup time">
          <Slots
            days={7}
            earliest={soonest(60)}
            isHalfHours
            onPick={(time) => {
              setPickupAt(time)
              setReturnAt(undefined)
            }}
            value={pickupAt}
          />
        </Section>
        <Section title="Return time">
          {!packageEnd || !returnAt ? (
            <Words>Choose the pickup time first.</Words>
          ) : (
            <>
              <Row body="The end of your package" icon={icons.calendar} on={returnAt === packageEnd} onPress={() => setReturnAt(undefined)} role="radio" title={showDate(packageEnd)} />
              {moreDays > 0 && (
                <>
                  <Words>Or keep it longer. Each extra hour costs {rupees(chosen.extraHourPaise)}.</Words>
                  <Slots days={Math.min(moreDays, 14)} earliest={soonest(30, packageEnd)} isHalfHours key={packageEnd.getTime()} onPick={setReturnAt} value={wantedReturn} />
                </>
              )}
            </>
          )}
        </Section>
        <Section title="Your documents">
          <Words>Bring your driving licence and Aadhaar card. The store checks the originals before you get the keys.</Words>
        </Section>
        <Section title="Advance payment">
          {advancePaise > 0 ? (
            <>
              <Words>{rupees(advancePaise)} now. You pay the rest when you bring the vehicle back.</Words>
              {modes.online && <Choice icon={payIcons.online} on={way === 'online'} onPress={() => setWay('online')} title="UPI / Card" />}
              {modes.wallet && (
                <Choice
                  disabled={balancePaise < advancePaise}
                  icon={payIcons.wallet}
                  on={way === 'wallet'}
                  onPress={() => setWay('wallet')}
                  title={`Wallet ${rupees(balancePaise)}${balancePaise < advancePaise ? ' (not enough)' : ''}`}
                />
              )}
              {modes.cash && (
                <Choice
                  body="Pay within 30 minutes. After that the vehicle is free for others again."
                  icon={payIcons.cash}
                  on={way === 'cash'}
                  onPress={() => setWay('cash')}
                  title="At the store"
                />
              )}
            </>
          ) : (
            <Words>No advance is needed. You pay when you bring the vehicle back.</Words>
          )}
        </Section>
        <Section title="Summary">
          <Summary
            lines={[
              ['Vehicle', vehicle.name],
              ['Package', chosen && `${chosen.label} · ${rupees(chosen.pricePaise)}`],
              ['Collect', store?.name],
              ['Pickup', pickupAt && showDate(pickupAt)],
              ['Return', returnAt && showDate(returnAt)],
              ['Advance', advancePaise ? rupees(advancePaise) : 'None'],
              ['Total', rupees(totalPaise)],
            ]}
          />
          <Words>
            Cancelling is free until {vehicle.freeCancelHours} hours before the pickup. After that we keep {vehicle.cancelFeeBps / 100}% of what you paid. The final
            price depends on the hours and km you used.
          </Words>
        </Section>
      </ScrollView>
      <Footer error={error}>
        {missing !== '' && <Words>{missing}</Words>}
        <Button
          busy={busy}
          disabled={missing !== ''}
          label={advancePaise > 0 && way !== 'cash' ? `Book · pay ${rupees(advancePaise)}` : 'Book rental'}
          onPress={() => void book()}
        />
      </Footer>
    </>
  )
}

const groups = [4, 6, 12, 24, 48, 72, 168]
const showHours = (hours: number) => (hours < 24 ? `${hours} h` : `${hours / 24} ${hours === 24 ? 'day' : 'days'}`)

/** A price for something that is not in the list. */
export function AskRental() {
  const { back, say, user } = useTaxi()
  const { bottom } = useSafeAreaInsets()
  const { data: choices } = useLoad(fetchChoices)
  const { data: quotes, reload } = useLoad(fetchQuotes)
  const { busy, error, run } = useAction()
  const [vehicle, setVehicle] = useState('')
  const [hours, setHours] = useState(24)
  const [pickupAt, setPickupAt] = useState<Date>()
  const [people, setPeople] = useState(4)
  const [bags, setBags] = useState(0)
  const [phone, setPhone] = useState(toPhone(user.phone))
  const [note, setNote] = useState('')
  const ask = () =>
    run(async () => {
      if (!pickupAt) return
      // Our team reads one text, so everything is said there.
      const details = [`Vehicle: ${vehicle || 'any'}`, `For: ${showHours(hours)}`, `People: ${people}`, `Bags: ${bags}`, `Phone: ${phone}`, note.trim()]
      await api('/mobility/rental/quotes', z.unknown(), {
        body: { details: details.filter(Boolean).join('\n'), pickupAt: pickupAt.toISOString(), returnAt: new Date(pickupAt.getTime() + hours * HOUR).toISOString() },
        method: 'POST',
      })
      setNote('')
      say('Our team has your request.')
      await reload()
    })
  const problem = !pickupAt ? 'Choose the pickup time.' : phone.length !== 10 ? 'Enter a 10-digit mobile number.' : ''
  return (
    <>
      <Header onBack={back} title="Ask for a price" />
      <ScrollView contentContainerStyle={[box.content, { paddingBottom: bottom + 24 }]} keyboardShouldPersistTaps="handled">
        <Section title="Which vehicle?">
          <Chosen>
            <Chip label="Any vehicle" on={vehicle === ''} onPress={() => setVehicle('')} />
            {choices?.vehicles.map(({ id, name }) => (
              <Chip key={id} label={name} on={vehicle === name} onPress={() => setVehicle(name)} />
            ))}
          </Chosen>
        </Section>
        <Section title="For how long?">
          <Chosen>
            {groups.map((one) => (
              <Chip key={one} label={showHours(one)} on={one === hours} onPress={() => setHours(one)} />
            ))}
          </Chosen>
        </Section>
        <Section title="From when?">
          <Slots days={14} earliest={soonest(24 * 60)} isHalfHours onPick={setPickupAt} value={pickupAt} />
        </Section>
        <View style={box.between}>
          <Label style={text.strong}>People</Label>
          <Counter max={60} name="people" onChange={setPeople} value={people} />
        </View>
        <View style={box.between}>
          <Label style={text.strong}>Bags</Label>
          <Counter max={60} min={0} name="bags" onChange={setBags} value={bags} />
        </View>
        <Field keyboardType="phone-pad" label="Mobile number" onChangeText={(value) => setPhone(toPhone(value))} value={phone} />
        <Field label="Anything else? (optional)" maxLength={600} multiline onChangeText={setNote} placeholder="A 12-seat van for a wedding" value={note} />
        {error !== '' && <Words style={text.error}>{error}</Words>}
        {problem !== '' && <Words>{problem}</Words>}
        <Button busy={busy} disabled={problem !== ''} icon={icons.send} label="Ask our team" onPress={() => void ask()} />
        {quotes && quotes.length > 0 && (
          <Section title="Your requests">
            {quotes.map((quote) => (
              <View key={quote.id} style={box.card}>
                <Words style={text.strong}>
                  {quote.status === 'quoted' ? `Our price: ${rupees(quote.quotedPaise)}` : quote.status === 'closed' ? 'Closed' : 'We are working on it'}
                </Words>
                <Words>{showDate(quote.pickupAt)}</Words>
                <Words>{quote.details}</Words>
                {quote.note !== '' && <Words style={styles.answer}>{quote.note}</Words>}
              </View>
            ))}
          </Section>
        )}
      </ScrollView>
    </>
  )
}
const Chosen = ({ children }: { children: ReactNode }) => <View style={[box.row, box.wrap]}>{children}</View>

/** The way of a rental, for its page. */
export const rentalSteps = ['Booked', 'Confirmed', 'With you', 'Returned']
export const stepOf = ({ status }: RentalDto) => ({ cancelled: -1, completed: 3, confirmed: 1, end_requested: 2, handed_over: 2, pending: 0 })[status]

const styles = themed(() => ({
  pressed: { opacity: 0.6 },
  photo: { alignItems: 'center', backgroundColor: color.field, borderRadius: 16, height: 68, justifyContent: 'center', overflow: 'hidden', width: 84 },
  photoFull: { height: 68, width: 84 },
  photoOwn: { height: 48, width: 70 },
  from: { alignItems: 'flex-end' },
  answer: { color: color.text, fontWeight: '600' },
}))

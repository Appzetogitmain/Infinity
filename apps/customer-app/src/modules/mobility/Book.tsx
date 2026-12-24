import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { z } from 'zod'
import { goodsTypeSchema, rideQuoteSchema, rideSchema } from '@shared/contracts/mobility'
import type { GoodsTypeDto, Place, RideQuote } from '@shared/contracts/mobility'
import { api } from '../../api'
import { toPhone } from '../../auth'
import { Button, Label, color } from '../../ui'
import { StreetMap } from './StreetMap'
import type { Marker } from './StreetMap'
import { vehicleIcon } from './Home'
import { PlacePicker, addressAt, cityCentre } from './Places'
import { WhenSheet } from './When'
import { locate } from './location'
import { distance, duration, linesOf, rupees, serviceNames, showDate, soonest } from './model'
import type { Service } from './model'
import { Bill, Chip, Chips, Field, Footer, Header, IconButton, Loading, Row, Sheet, TextLink, Words, box, icons, text } from './parts'
import { newKey, useTaxi } from './store'
import { messageOf, useAction, useLoad } from './useLoad'

type Vehicle = RideQuote['vehicles'][number]
type Trip = {
  service: Service
  pickup: Place
  drop: Place
  stops: Place[]
  scheduledFor: string | null
  outstation: { tripType: 'one_way' | 'round_trip'; returnAt: string | null; passengers: number } | null
}
const MAX_STOPS = 3
/** The server wants 30 minutes. The customer also needs time to finish. */
const MINUTES_AHEAD = 35
const goodsSchema = z.array(goodsTypeSchema)
const fetchGoods = () => api('/mobility/goods-types', goodsSchema)

/** Asks the server for the prices whenever the trip changes. */
function useQuote(trip: Trip | undefined, promoCode: string) {
  const body = useMemo(() => trip && { ...trip, promoCode }, [trip, promoCode])
  const [answer, setAnswer] = useState<{ body: unknown; quote?: RideQuote; error?: string }>()
  const latest = useRef(0)
  const ask = useCallback(async () => {
    const turn = ++latest.current // an answer that comes late never replaces a newer one
    if (!body) return
    const next = await api('/mobility/quote', rideQuoteSchema, { body, method: 'POST' })
      .then((quote) => ({ body, quote }))
      .catch((e: unknown) => ({ body, error: messageOf(e) }))
    if (turn !== latest.current) return
    setAnswer((now) => ({ ...now, ...next, error: 'error' in next ? next.error : '' }))
  }, [body])
  useEffect(() => {
    const timer = setTimeout(() => void ask(), 250)
    return () => clearTimeout(timer)
  }, [ask])
  const isFresh = body !== undefined && answer?.body === body
  return { error: isFresh ? answer.error : '', isFresh, quote: body && answer?.quote, refresh: ask }
}

const emptyParcel = { goodsTypeId: '', note: '', payer: 'sender', receiverName: '', receiverPhone: '', senderName: '', senderPhone: '', weightSlotId: '' }
type Parcel = typeof emptyParcel

type Picking = { field: 'pickup' | 'drop' } | { field: 'stop'; index: number }

/** Where, when, with what and how to pay. One page for rides, parcels and outstation trips. */
export function Book({ service, drop: firstDrop }: { service: Service; drop?: Place }) {
  const { back, config, reset, user } = useTaxi()
  const [pickup, setPickup] = useState<Place>()
  const [drop, setDrop] = useState(firstDrop)
  const [stops, setStops] = useState<Place[]>([])
  const [picking, setPicking] = useState<Picking>()
  const [startAt, setStartAt] = useState<Date>()
  const [returnAt, setReturnAt] = useState<Date>()
  const [tripType, setTripType] = useState<'one_way' | 'round_trip'>('one_way')
  const [passengers, setPassengers] = useState(1)
  const [sheet, setSheet] = useState<'start' | 'return' | 'promo' | 'bill'>()
  const [promoCode, setPromoCode] = useState('')
  const [planId, setPlanId] = useState<string>()
  const [vehicleId, setVehicleId] = useState<string>()
  const [method, setMethod] = useState<'cash' | 'online'>('cash')
  const [parcel, setParcel] = useState<Parcel>({ ...emptyParcel, senderName: user.name, senderPhone: user.phone })
  const [key] = useState(newKey)
  const { busy, error: refused, run } = useAction()
  const isParcel = service === 'parcel'
  const isOutstation = service === 'outstation'

  // The pickup is usually where the customer is.
  useEffect(() => {
    void locate()
      .then(async (point) => ({ ...point, address: await addressAt(point) }))
      // Without an address the driver still gets the exact point.
      .then((place) => setPickup((now) => now ?? { ...place, address: place.address || 'Current location' }))
      .catch(() => {})
  }, [])

  const needsReturn = isOutstation && tripType === 'round_trip' && !returnAt
  const trip = useMemo<Trip | undefined>(
    () =>
      pickup && drop && !needsReturn
        ? {
            drop,
            outstation: isOutstation
              ? { passengers, returnAt: tripType === 'round_trip' ? (returnAt?.toISOString() ?? null) : null, tripType }
              : null,
            pickup,
            scheduledFor: startAt?.toISOString() ?? null,
            service,
            stops,
          }
        : undefined,
    [pickup, drop, stops, startAt, returnAt, tripType, passengers, needsReturn, isOutstation, service]
  )
  const { quote, error, isFresh, refresh } = useQuote(trip, promoCode)
  const { data: goods } = useLoad(useCallback(() => (isParcel ? fetchGoods() : Promise.resolve([])), [isParcel]))

  const vehicle = quote?.vehicles.find(({ vehicleTypeId }) => vehicleTypeId === vehicleId) ?? quote?.vehicles[0]
  const plan = config?.insurancePlans.find(({ id }) => id === planId)
  const goodsType = goods?.find(({ id }) => id === parcel.goodsTypeId)
  const slot = goodsType?.weightSlots.find(({ id }) => id === parcel.weightSlotId)
  const methods = vehicle?.paymentMethods.filter((one) => one === 'cash' || parcel.payer === 'sender') ?? []
  const paymentMethod = methods.includes(method) ? method : methods[0]
  const totalPaise = vehicle ? vehicle.fare.totalPaise + (slot?.pricePaise ?? 0) + (plan?.pricePaise ?? 0) - vehicle.discountPaise : 0

  const missing = isParcel && trip ? missingOf(parcel, goodsType) : ''
  const book = () =>
    run(async () => {
      if (!trip || !vehicle || !paymentMethod) return
      try {
        const ride = await api('/mobility/rides', rideSchema, {
          body: {
            ...trip,
            expectedTotalPaise: totalPaise,
            insurancePlanId: plan?.id ?? null,
            parcel: isParcel ? { ...parcel, weightSlotId: parcel.weightSlotId || null } : null,
            paymentMethod,
            promoCode,
            vehicleTypeId: vehicle.vehicleTypeId,
          },
          headers: { 'Idempotency-Key': key },
          method: 'POST',
        })
        reset({ id: ride.id, name: 'ride' })
      } catch (e) {
        void refresh() // The price may have changed.
        throw e
      }
    })

  const markers: Marker[] = [
    ...(pickup ? [{ ...pickup, id: 'pickup', kind: 'pickup' as const }] : []),
    ...stops.map((stop, i) => ({ ...stop, id: `stop${i}`, kind: 'stop' as const })),
    ...(drop ? [{ ...drop, id: 'drop', kind: 'drop' as const }] : []),
  ]
  const near = pickup ?? drop ?? cityCentre
  const onPick = (place: Place) => {
    if (picking?.field === 'pickup') setPickup(place)
    if (picking?.field === 'drop') setDrop(place)
    if (picking?.field === 'stop') setStops((now) => [...now.slice(0, picking.index), place, ...now.slice(picking.index + 1)])
    setPicking(undefined)
  }

  return (
    <>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={box.fill}>
        <Header onBack={back} title={isParcel ? 'Send a parcel' : isOutstation ? 'Outstation trip' : 'Book a ride'} />
        <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
          {/* A new place shows the whole trip again. */}
          <StreetMap fit={markers.length ? markers : [near]} key={markers.map((m) => `${m.latitude},${m.longitude}`).join('|')} markers={markers} style={styles.map} />

          <View style={styles.places}>
            <Row
              body={pickup?.address ?? 'Choose the pickup'}
              icon={icons.locate}
              onPress={() => setPicking({ field: 'pickup' })}
              title={isParcel ? 'Collect from' : 'Pickup'}
            />
            {stops.map((stop, index) => (
              <Row
                body={stop.address}
                icon={icons.pin}
                key={index}
                onPress={() => setPicking({ field: 'stop', index })}
                right={<IconButton icon={icons.close} label={`Remove stop ${index + 1}`} onPress={() => setStops((now) => now.filter((_, i) => i !== index))} />}
                title={`Stop ${index + 1}`}
              />
            ))}
            <Row
              body={drop?.address ?? (isParcel ? 'Where does it go?' : 'Where are you going?')}
              icon={icons.pin}
              onPress={() => setPicking({ field: 'drop' })}
              title={isParcel ? 'Deliver to' : 'Drop'}
            />
          </View>
          <View style={box.between}>
            {pickup && drop ? (
              <TextLink
                label="Swap pickup and drop"
                onPress={() => {
                  setPickup(drop)
                  setDrop(pickup)
                }}
              />
            ) : (
              <View />
            )}
            {service === 'ride' && drop && stops.length < MAX_STOPS && (
              <TextLink label="+ Add a stop" onPress={() => setPicking({ field: 'stop', index: stops.length })} />
            )}
          </View>

          {isOutstation && (
            <View style={box.row}>
              <Chip label="One way" on={tripType === 'one_way'} onPress={() => setTripType('one_way')} />
              <Chip label="Round trip" on={tripType === 'round_trip'} onPress={() => setTripType('round_trip')} />
            </View>
          )}
          <View style={box.row}>
            <Chip label="Now" on={!startAt} onPress={() => setStartAt(undefined)} />
            <Chip label={startAt ? showDate(startAt) : 'Later'} on={Boolean(startAt)} onPress={() => setSheet('start')} />
          </View>
          {isOutstation && tripType === 'round_trip' && (
            <Row icon={icons.calendar} onPress={() => setSheet('return')} title="Coming back" body={returnAt ? showDate(returnAt) : 'Choose the day and time'} />
          )}
          {isOutstation && (
            <View style={box.gap}>
              <Label style={text.strong}>People</Label>
              <Chips>
                {[1, 2, 3, 4, 5, 6].map((count) => (
                  <Chip key={count} label={String(count)} on={count === passengers} onPress={() => setPassengers(count)} />
                ))}
              </Chips>
            </View>
          )}

          {isParcel && trip && <ParcelForm goods={goods ?? []} onChange={setParcel} parcel={parcel} />}

          {trip && !quote && !error && <Loading />}
          {quote && (
            <View style={[box.gap, !isFresh && styles.old]}>
              <Words>
                {distance(quote.distanceMeters)}, about {duration(quote.durationMinutes)}
              </Words>
              {quote.vehicles.length === 0 && <Words style={text.strong}>No vehicle is available for this trip.</Words>}
              {quote.vehicles.map((one) => (
                <VehicleRow key={one.vehicleTypeId} on={one === vehicle} onPress={() => setVehicleId(one.vehicleTypeId)} vehicle={one} isParcel={isParcel} />
              ))}
            </View>
          )}

          {vehicle && (
            <>
              <Row
                body={promoCode ? `You save ${rupees(vehicle.discountPaise)}` : 'See the offers or type a code'}
                icon={icons.coupon}
                onPress={() => (promoCode ? setPromoCode('') : setSheet('promo'))}
                right={<Label style={styles.link}>{promoCode ? 'Remove' : 'Apply'}</Label>}
                title={promoCode || 'Promo code'}
              />
              {config?.insurancePlans.map((one) => (
                <Row
                  body={one.description}
                  icon={icons.cover}
                  key={one.id}
                  on={one.id === planId}
                  onPress={() => setPlanId(one.id === planId ? undefined : one.id)}
                  right={rupees(one.pricePaise)}
                  role="checkbox"
                  title={one.name}
                />
              ))}
              <View style={box.gap}>
                <Label style={text.strong}>Pay</Label>
                <View style={box.row}>
                  {methods.map((one) => (
                    <Chip key={one} label={one === 'cash' ? 'Cash to the driver' : 'Online after the trip'} on={one === paymentMethod} onPress={() => setMethod(one)} />
                  ))}
                </View>
              </View>
            </>
          )}
        </ScrollView>
        <Footer error={error || refused || ''}>
          {vehicle && <TextLink label={`${rupees(totalPaise)} in total. See the bill`} onPress={() => setSheet('bill')} />}
          {missing !== '' && <Words>{missing}</Words>}
          <Button
            busy={busy || (Boolean(trip) && !isFresh)}
            disabled={!vehicle || !isFresh || Boolean(error) || missing !== ''}
            label={vehicle ? `Book ${vehicle.name}` : `Book ${serviceNames[service].toLowerCase()}`}
            onPress={() => void book()}
          />
        </Footer>
      </KeyboardAvoidingView>

      {picking && (
        <PlacePicker
          near={near}
          onClose={() => setPicking(undefined)}
          onPick={onPick}
          title={picking.field === 'pickup' ? 'Pickup' : picking.field === 'drop' ? 'Where to?' : 'Stop on the way'}
        />
      )}
      {sheet === 'start' && (
        <WhenSheet days={6} earliest={soonest(MINUTES_AHEAD)} onClose={() => setSheet(undefined)} onPick={setStartAt} title="When do you leave?" value={startAt} />
      )}
      {sheet === 'return' && (
        <WhenSheet
          days={29}
          earliest={soonest(75, startAt)}
          onClose={() => setSheet(undefined)}
          onPick={setReturnAt}
          title="When do you come back?"
          value={returnAt}
        />
      )}
      {sheet === 'promo' && (
        <Promos
          onClose={() => setSheet(undefined)}
          onPick={(code) => {
            setPromoCode(code)
            setSheet(undefined)
          }}
        />
      )}
      {sheet === 'bill' && vehicle && (
        <Sheet onClose={() => setSheet(undefined)} title={vehicle.name}>
          <Bill
            lines={[
              ...linesOf(vehicle.fare),
              ['Weight', slot?.pricePaise ?? 0],
              [plan?.name ?? 'Cover', plan?.pricePaise ?? 0],
              ['Promo code', -vehicle.discountPaise],
            ]}
            totalPaise={totalPaise}
          />
          <Words>Waiting at the pickup and a fee from an earlier cancellation can be added at the end.</Words>
        </Sheet>
      )}
    </>
  )
}

function VehicleRow({ vehicle, isParcel, on, onPress }: { vehicle: Vehicle; isParcel: boolean; on: boolean; onPress: () => void }) {
  const { fare, discountPaise } = vehicle
  return (
    <Row
      body={isParcel ? 'Brings your parcel' : `${vehicle.seats} ${vehicle.seats === 1 ? 'seat' : 'seats'}${fare.surgePaise ? ', busy time price' : ''}`}
      icon={vehicleIcon(vehicle.name)}
      on={on}
      onPress={onPress}
      right={
        <View style={styles.price}>
          <Label style={text.title}>{rupees(fare.totalPaise - discountPaise)}</Label>
          {discountPaise > 0 && <Words style={styles.struck}>{rupees(fare.totalPaise)}</Words>}
        </View>
      }
      role="radio"
      title={vehicle.name}
    />
  )
}

/** What is still to be filled in, as a sentence. Empty when the parcel can be booked. */
function missingOf(parcel: Parcel, goodsType: GoodsTypeDto | undefined) {
  if (!goodsType) return 'Choose what you send.'
  if (goodsType.weightSlots.length > 0 && !goodsType.weightSlots.some(({ id }) => id === parcel.weightSlotId)) return 'Choose the weight.'
  if (parcel.senderName.trim().length < 2 || parcel.senderPhone.length !== 10) return 'Add the name and phone of the sender.'
  if (parcel.receiverName.trim().length < 2 || parcel.receiverPhone.length !== 10) return 'Add the name and phone of the receiver.'
  return ''
}

function ParcelForm({ goods, parcel, onChange }: { goods: GoodsTypeDto[]; parcel: Parcel; onChange: (parcel: Parcel) => void }) {
  const set = (change: Partial<Parcel>) => onChange({ ...parcel, ...change })
  const slots = goods.find(({ id }) => id === parcel.goodsTypeId)?.weightSlots ?? []
  const person = (who: 'sender' | 'receiver') => (
    <View style={styles.pair}>
      <Field
        label={who === 'sender' ? 'Sender' : 'Receiver'}
        maxLength={60}
        onChangeText={(name) => set({ [`${who}Name`]: name })}
        placeholder="Name"
        style={box.fill}
        value={parcel[`${who}Name`]}
      />
      <Field
        keyboardType="phone-pad"
        label="Phone"
        onChangeText={(phone) => set({ [`${who}Phone`]: toPhone(phone) })}
        placeholder="10 digits"
        style={box.fill}
        value={parcel[`${who}Phone`]}
      />
    </View>
  )
  return (
    <View style={box.card}>
      <Label style={text.strong}>What do you send?</Label>
      <View style={[box.row, box.wrap]}>
        {goods.map(({ id, name }) => (
          <Chip key={id} label={name} on={id === parcel.goodsTypeId} onPress={() => set({ goodsTypeId: id, weightSlotId: '' })} />
        ))}
      </View>
      {slots.length > 0 && (
        <View style={[box.row, box.wrap]}>
          {slots.map(({ id, label, pricePaise }) => (
            <Chip key={id} label={pricePaise ? `${label} +${rupees(pricePaise)}` : label} on={id === parcel.weightSlotId} onPress={() => set({ weightSlotId: id })} />
          ))}
        </View>
      )}
      {person('sender')}
      {person('receiver')}
      <Label style={text.strong}>Who pays?</Label>
      <View style={box.row}>
        <Chip label="Sender" on={parcel.payer === 'sender'} onPress={() => set({ payer: 'sender' })} />
        <Chip label="Receiver, in cash" on={parcel.payer === 'receiver'} onPress={() => set({ payer: 'receiver' })} />
      </View>
      <Field label="Note for the driver (optional)" maxLength={300} onChangeText={(note) => set({ note })} value={parcel.note} />
    </View>
  )
}

function Promos({ onPick, onClose }: { onPick: (code: string) => void; onClose: () => void }) {
  const { config } = useTaxi()
  const [code, setCode] = useState('')
  return (
    <Sheet onClose={onClose} title="Promo codes">
      <View style={styles.code}>
        <Field
          autoCapitalize="characters"
          autoCorrect={false}
          label="Have a code?"
          maxLength={20}
          onChangeText={(value) => setCode(value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
          style={box.fill}
          value={code}
        />
        <Chip label="Apply" on={code.length >= 3} onPress={() => code.length >= 3 && onPick(code)} />
      </View>
      {config?.promos.length === 0 && <Words>There are no offers right now.</Words>}
      {config?.promos.map((promo) => (
        <Row body={promo.description} icon={icons.coupon} key={promo.code} onPress={() => onPick(promo.code)} title={promo.code} />
      ))}
    </Sheet>
  )
}

const styles = StyleSheet.create({
  map: { borderRadius: 18, height: 190 },
  places: { gap: 8 },
  old: { opacity: 0.5 },
  price: { alignItems: 'flex-end' },
  struck: { textDecorationLine: 'line-through' },
  link: { color: color.purple, fontSize: 13.5, fontWeight: '700' },
  pair: { flexDirection: 'row', gap: 12 },

  code: { alignItems: 'flex-end', flexDirection: 'row', gap: 10 },
})

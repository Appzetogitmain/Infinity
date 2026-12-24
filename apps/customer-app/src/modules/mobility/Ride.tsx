import { useCallback, useState } from 'react'
import { Alert, Linking, ScrollView, StyleSheet, View } from 'react-native'
import { z } from 'zod'
import { rideAlternativeSchema, rideSchema, sosSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { walletSchema } from '@shared/contracts/payments'
import { api } from '../../api'
import { Button, Icon, Label, color } from '../../ui'
import { StreetMap } from './StreetMap'
import type { Marker } from './StreetMap'
import { vehicleIcon } from './Home'
import { locate } from './location'
import { billOf, boostChoices, describe, distance, duration, isLive, mustPay, rupees, serviceNames, showDate } from './model'
import { Bill, Chip, Chips, Failed, Field, Header, IconButton, Loading, Row, Sheet, Words, box, icons, text } from './parts'
import { payFromBalance, payOnline } from './pay'
import { useTaxi } from './store'
import { useAction, useLoad } from './useLoad'

const tips = [0, 1000, 2000, 5000]
const alternativesSchema = z.array(rideAlternativeSchema)
type Change = (path: string, body?: object) => Promise<boolean>

/** One ride, from the search to the review. */
export function RidePage({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back } = useTaxi()
  const load = useCallback(() => api(`/mobility/rides/${id}`, rideSchema), [id])
  const [isOver, setIsOver] = useState(false)
  // Often while something can happen. A finished ride does not change any more.
  const { data: ride, error, reload } = useLoad(load, !isInFront || isOver ? 0 : 5_000)
  const isDone = ride !== undefined && !isLive(ride.status) && !mustPay(ride)
  if (isDone !== isOver) setIsOver(isDone)
  return (
    <>
      <Header onBack={back} right={ride && isLive(ride.status) ? <Sos ride={ride} /> : undefined} title={ride ? serviceNames[ride.service] : 'Your ride'} />
      {ride ? <Details reload={reload} ride={ride} /> : error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
    </>
  )
}

function Details({ ride, reload }: { ride: RideDto; reload: () => Promise<void> }) {
  const { open } = useTaxi()
  const { busy, error, run } = useAction()
  const [isCancelling, setIsCancelling] = useState(false)
  const { driver, parcel } = ride
  const status = describe(ride)
  const change: Change = (path, body = {}) =>
    run(async () => {
      try {
        await api(`/mobility/rides/${ride.id}/${path}`, rideSchema, { body, method: 'POST' })
      } finally {
        await reload()
      }
    })

  const markers: Marker[] = [
    { ...ride.pickup, id: 'pickup', kind: 'pickup' },
    ...ride.stops.map((stop, i) => ({ ...stop, id: `stop${i}`, kind: 'stop' as const })),
    { ...ride.drop, id: 'drop', kind: 'drop' },
    ...(driver?.location ? [{ ...driver.location, icon: vehicleIcon(ride.vehicle), id: 'driver', kind: 'vehicle' as const }] : []),
  ]
  // Before the trip starts only the driver and the pickup matter.
  const isComing = ride.status === 'accepted' || ride.status === 'arriving'
  const fit = isComing && driver?.location ? [ride.pickup, driver.location] : markers

  return (
    <ScrollView contentContainerStyle={box.content} keyboardShouldPersistTaps="handled">
      {isLive(ride.status) && <StreetMap fit={fit} markers={markers} style={styles.map} />}
      <View accessibilityLiveRegion="polite" style={styles.status}>
        <Words style={text.title}>{status.title}</Words>
        <Words>{status.body}</Words>
      </View>
      {error !== '' && <Words style={text.error}>{error}</Words>}

      {ride.status === 'searching' && <Searching busy={busy} change={change} ride={ride} />}

      {ride.startOtp && isComing && <Code code={ride.startOtp} label="Start code" />}
      {ride.dropOtp && ['started', 'arrived'].includes(ride.status) && <Code code={ride.dropOtp} label="Delivery code, for the receiver" />}

      {driver && (
        <View style={[box.card, box.row]}>
          <Icon size={28} source={vehicleIcon(ride.vehicle)} tint={color.purple} />
          <View style={box.fill}>
            <Label style={text.strong}>{driver.name}</Label>
            <Words>
              {driver.vehicleNumber}, {ride.vehicle}
              {driver.rating !== null && `, ${driver.rating.toFixed(1)} of 5`}
            </Words>
          </View>
          {isLive(ride.status) && (
            <>
              <IconButton icon={icons.chat} label="Write to the driver" onPress={() => open({ id: ride.id, name: 'chat' })} />
              <IconButton icon={icons.phone} label="Call the driver" onPress={() => void Linking.openURL(`tel:+91${driver.phone}`)} />
            </>
          )}
        </View>
      )}

      {mustPay(ride) && <Pay change={change} reload={reload} ride={ride} />}
      {ride.status === 'completed' && ride.driver && !mustPay(ride) && <Rate busy={busy} change={change} ride={ride} />}

      <View style={box.card}>
        <Place label={parcel ? 'Collect from' : 'Pickup'} address={ride.pickup.address} />
        {ride.stops.map((stop, i) => (
          <Place address={stop.address} key={i} label={`Stop ${i + 1}`} />
        ))}
        <Place label={parcel ? 'Deliver to' : 'Drop'} address={ride.drop.address} />
        <Words>
          {distance(ride.distanceMeters)}, about {duration(ride.durationMinutes)}. {showDate(ride.scheduledFor)}
        </Words>
        {ride.outstation?.returnAt && (
          <Words>
            Back {showDate(ride.outstation.returnAt)}, {ride.outstation.days} {ride.outstation.days === 1 ? 'day' : 'days'}
          </Words>
        )}
        {parcel && (
          <Words>
            {parcel.goods} {parcel.weight}. For {parcel.receiverName}, {parcel.receiverPhone}. The {parcel.payer} pays.
          </Words>
        )}
      </View>

      {ride.status === 'cancelled' ? (
        ride.cancelFeePaise > 0 && <Words>A fee of {rupees(ride.cancelFeePaise)} is added to your next ride.</Words>
      ) : (
        <Bill
          lines={billOf(ride)}
          total={ride.status === 'completed' && !mustPay(ride) ? 'Paid' : ride.paymentMethod === 'cash' ? 'To pay in cash' : 'To pay online'}
          totalPaise={ride.totalPaise}
        />
      )}

      {ride.cancelNowPaise !== null && <Row icon={icons.close} onPress={() => setIsCancelling(true)} title="Cancel this trip" />}
      <Row icon={icons.help} onPress={() => open({ name: 'help' })} title="Get help" />
      {isCancelling && ride.cancelNowPaise !== null && (
        <Cancel
          feePaise={ride.cancelNowPaise}
          onCancel={(reason) => {
            setIsCancelling(false)
            void change('cancel', { reason })
          }}
          onClose={() => setIsCancelling(false)}
        />
      )}
    </ScrollView>
  )
}

const Place = ({ label, address }: { label: string; address: string }) => (
  <View>
    <Words style={text.small}>{label}</Words>
    <Words style={styles.address}>{address}</Words>
  </View>
)

const Code = ({ label, code }: { label: string; code: string }) => (
  <View style={[box.card, box.between]}>
    <Label style={text.strong}>{label}</Label>
    <Label accessibilityLabel={code.split('').join(' ')} style={styles.code}>
      {code}
    </Label>
  </View>
)

/** Prices of drivers, a higher price and other vehicles, while no driver has accepted. */
function Searching({ ride, busy, change }: { ride: RideDto; busy: boolean; change: Change }) {
  const load = useCallback(() => api(`/mobility/rides/${ride.id}/alternatives`, alternativesSchema), [ride.id])
  const { data: others } = useLoad(load, 20_000)
  const higher = boostChoices(ride.fare.totalPaise, ride.boostPaise)
  return (
    <>
      {ride.bids.map((bid) => (
        <Row
          body={`${distance(bid.metersToPickup)} away${bid.rating === null ? '' : `, ${bid.rating.toFixed(1)} of 5`}`}
          icon={icons.car}
          key={bid.driverId}
          on
          onPress={() => !busy && void change(`bids/${bid.driverId}/accept`)}
          right={<Label style={styles.link}>Accept {rupees(bid.totalPaise)}</Label>}
          title={`${bid.name} asks ${rupees(bid.totalPaise)}`}
        />
      ))}
      {higher.length > 0 && (
        <View style={box.card}>
          <Label style={text.strong}>Offer more to find a driver faster</Label>
          <Words>{ride.boostPaise ? `You added ${rupees(ride.boostPaise)}.` : 'Drivers see the higher price.'}</Words>
          <Chips>
            {higher.map((boostPaise) => (
              <Chip key={boostPaise} label={`+${rupees(boostPaise)}`} onPress={() => !busy && void change('boost', { boostPaise })} />
            ))}
          </Chips>
        </View>
      )}
      {others && others.length > 0 && <Label style={text.strong}>Or take another vehicle near you</Label>}
      {others?.map((other) => (
        <Row
          body={`${distance(other.metersAway)} away`}
          icon={vehicleIcon(other.name)}
          key={other.vehicleTypeId}
          onPress={() => !busy && void change('switch', { expectedTotalPaise: other.totalPaise, vehicleTypeId: other.vehicleTypeId })}
          right={rupees(other.totalPaise)}
          title={other.name}
        />
      ))}
    </>
  )
}

const fetchWallet = () => api('/wallet', walletSchema)
function Pay({ ride, change, reload }: { ride: RideDto; change: Change; reload: () => Promise<void> }) {
  const { user } = useTaxi()
  const { data: wallet } = useLoad(fetchWallet)
  const { busy, error, run } = useAction()
  const pay = (how: () => Promise<unknown>) =>
    run(async () => {
      try {
        await how()
      } finally {
        await reload()
      }
    })
  return (
    <View style={box.card}>
      <Label style={text.strong}>Tip your driver</Label>
      <Chips>
        {tips.map((tipPaise) => (
          <Chip key={tipPaise} label={tipPaise ? rupees(tipPaise) : 'No tip'} on={tipPaise === ride.tipPaise} onPress={() => void change('tip', { tipPaise })} />
        ))}
      </Chips>
      {error !== '' && <Words style={text.error}>{error}</Words>}
      <Button busy={busy} label={`Pay ${rupees(ride.totalPaise)}`} onPress={() => void pay(() => payOnline(ride.id, user.phone))} />
      {wallet && wallet.balancePaise >= ride.totalPaise && (
        <Row body={`You have ${rupees(wallet.balancePaise)}`} icon={icons.wallet} onPress={() => !busy && void pay(() => payFromBalance(ride.id))} title="Pay from my balance" />
      )}
      <Words>Payment does not work? Pay the driver in cash, and they mark it as paid.</Words>
    </View>
  )
}

function Rate({ ride, busy, change }: { ride: RideDto; busy: boolean; change: Change }) {
  const [rating, setRating] = useState(0)
  const [review, setReview] = useState('')
  if (ride.rating !== null) return <Words>You gave {ride.rating} of 5 stars.</Words>
  return (
    <View style={box.card}>
      <Label style={text.strong}>How was your driver?</Label>
      <View style={box.row}>
        {[1, 2, 3, 4, 5].map((stars) => (
          <IconButton
            icon={icons.star}
            key={stars}
            label={`${stars} of 5`}
            onPress={() => setRating(stars)}
            style={stars <= rating ? styles.starOn : {}}
            tint={stars <= rating ? color.navy : color.textMuted}
          />
        ))}
      </View>
      {rating > 0 && (
        <>
          <Field label="Tell us more (optional)" maxLength={500} multiline onChangeText={setReview} value={review} />
          <Button busy={busy} icon={icons.check} label="Send" onPress={() => void change('rating', { rating, review: review.trim() })} />
        </>
      )}
    </View>
  )
}

function Cancel({ feePaise, onCancel, onClose }: { feePaise: number; onCancel: (reason: string) => void; onClose: () => void }) {
  const { config } = useTaxi()
  return (
    <Sheet onClose={onClose} title="Why do you cancel?">
      <Words style={feePaise ? text.error : undefined}>
        {feePaise ? `Cancelling now costs ${rupees(feePaise)}. It is added to your next ride.` : 'Cancelling is free right now.'}
      </Words>
      {(config?.cancelReasons ?? ['Plans have changed']).map((reason) => (
        <Row key={reason} onPress={() => onCancel(reason)} title={reason} />
      ))}
    </Sheet>
  )
}

/** Alerts our team at once, and opens the phone with the emergency number. */
function Sos({ ride }: { ride: RideDto }) {
  const { config } = useTaxi()
  const number = config?.emergencyNumber ?? '112'
  const send = async () => {
    // The alert must not wait for the location.
    const location = await Promise.race([locate(), new Promise<null>((done) => setTimeout(() => done(null), 3_000))]).catch(() => null)
    await api('/mobility/sos', sosSchema, { body: { location, rideId: ride.id }, method: 'POST' })
    Alert.alert('Our team sees your alert', `In danger? Stay on the phone with ${number}.`)
  }
  const press = () =>
    Alert.alert('Do you need help?', `This alerts our team and calls ${number}.`, [
      { style: 'cancel', text: 'No' },
      {
        onPress: () => {
          void Linking.openURL(`tel:${number}`).catch(() => {})
          void send().catch(() => Alert.alert('Could not reach our team', `Please call ${number}.`))
        },
        style: 'destructive',
        text: 'Get help',
      },
    ])
  return <IconButton icon={icons.sos} label="Emergency" onPress={press} style={styles.sos} tint={color.white} />
}

const styles = StyleSheet.create({
  map: { borderRadius: 18, height: 260 },
  status: { gap: 2 },
  address: { color: color.text, fontSize: 14.5 },
  code: { color: color.purple, fontSize: 26, fontWeight: '800', letterSpacing: 6 },
  link: { color: color.purple, fontSize: 14, fontWeight: '700' },
  starOn: { backgroundColor: color.yellow },
  sos: { backgroundColor: color.error },
})

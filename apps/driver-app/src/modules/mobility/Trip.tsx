import { useCallback, useState } from 'react'
import { Alert, Linking, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { raiseSosSchema, sosSchema } from '@shared/contracts/mobility'
import type { DriverStep, RideDto } from '@shared/contracts/mobility'
import { StreetMap } from '../../StreetMap'
import type { Marker } from '../../StreetMap'
import { vehiclePhoto } from '../../Vehicles'
import { api } from '../../api'
import { distance, rupees, showDate } from '../../format'
import { locate } from '../../location'
import { Chip, Chips, Page, Problem, Sheet, SmallButton, State, Words, styles as shared } from '../../parts'
import { Button, Card, Field, Label, color } from '../../ui'
import { useAction, useLoad } from '../../useLoad'
import { Stop } from './Offers'
import { icons } from './icons'
import { describe, isOver, isUnpaid, nextStep, serviceNames, targetOf, wayTo } from './model'
import { useTaxi } from './store'
import { doStep, giveBack, loadTrip, takeCash } from './useRides'

const openLink = (url: string) =>
  void Linking.openURL(url).catch(() => Alert.alert('Could not open this', 'Please try again.'))
const call = (phone: string) => openLink(`tel:+91${phone}`)

/** The trip of now: where to go, what to do next, and the customer. */
export function CurrentTrip({ ride, onRide }: { ride: RideDto; onRide: (ride: RideDto | null) => void }) {
  const { title, body } = describe(ride)
  return (
    <Page map={<TripMap ride={ride} />} subtitle={body} title={title}>
      <Trip onRide={onRide} ride={ride} />
      {isOver(ride) && <Button label="Done" onPress={() => onRide(null)} />}
    </Page>
  )
}

/** An earlier trip. */
export function TripPage({ id }: { id: string }) {
  const { back } = useTaxi()
  const load = useCallback(() => loadTrip(id), [id])
  const { data: ride, error, reload } = useLoad(load)
  return (
    <Page map={ride && <TripMap ride={ride} />} onBack={back} subtitle={ride && showDate(ride.scheduledFor)} title={ride ? serviceNames[ride.service] : 'Trip'}>
      {ride ? (
        <Trip onRide={() => void reload()} ride={ride} />
      ) : (
        <State error={error} onRetry={() => void reload()} />
      )}
    </Page>
  )
}

/** The places of a trip, and the driver while it runs. */
function TripMap({ ride }: { ride: RideDto }) {
  const { duty } = useTaxi()
  const insets = useSafeAreaInsets()
  const markers: Marker[] = [
    { ...ride.pickup, id: 'pickup', kind: 'pickup' },
    ...ride.stops.map((stop, i): Marker => ({ ...stop, id: `stop ${i}`, kind: 'stop' })),
    { ...ride.drop, id: 'drop', kind: 'drop' },
  ]
  // On the way, only the next place matters.
  const me = nextStep(ride) ? duty.place : undefined
  if (me) markers.unshift({ ...me, id: 'me', kind: 'me', photo: vehiclePhoto[duty.vehicle] })
  return <StreetMap covered={insets.top} fit={me ? [me, targetOf(ride)] : markers} isFixed markers={markers} style={styles.map} />
}

function Trip({ ride, onRide }: { ride: RideDto; onRide: (ride: RideDto | null) => void }) {
  const { open, duty } = useTaxi()
  const { busy, error, run } = useAction()
  const [code, setCode] = useState('')
  const [isLeaving, setIsLeaving] = useState(false)
  const step = nextStep(ride)
  const { parcel, outstation, customer } = ride
  const canLeave = ride.status === 'accepted' || ride.status === 'arriving'

  const go = () =>
    void run(async () => {
      if (!step) return
      if (step.needsCode && code.length < 4) throw new Error('Enter the 4-digit code.')
      if (step.to === 'arriving') await duty.share() // the server checks that the driver is at the pickup
      onRide(await doStep(ride.id, (step.needsCode ? { code, to: step.to } : { to: step.to }) as DriverStep))
      setCode('')
    })

  return (
    <>
      {ride.status !== 'cancelled' && (
        <Card>
          <View style={shared.line}>
            <View style={shared.fill}>
              <Label style={shared.muted}>You earn</Label>
              <Label style={shared.big}>{rupees(ride.driverPaise ?? 0)}</Label>
            </View>
            <View style={styles.pay}>
              <Label style={shared.muted}>{ride.paymentMethod === 'cash' ? 'Cash to collect' : ride.paymentStatus === 'paid' ? 'Paid online' : 'Pays online'}</Label>
              <Label style={shared.strong}>{rupees(ride.totalPaise)}</Label>
            </View>
          </View>
          {parcel?.payer === 'receiver' && <Words>The receiver pays.</Words>}
          {ride.tipPaise > 0 && <Words>With a tip of {rupees(ride.tipPaise)} for you.</Words>}
          {isUnpaid(ride) && (
            <SmallButton
              disabled={busy}
              icon={icons.money}
              label={`I got ${rupees(ride.totalPaise)} in cash`}
              onPress={() =>
                Alert.alert('Did you get the cash?', `Only confirm when you have ${rupees(ride.totalPaise)}.`, [
                  { style: 'cancel', text: 'Not yet' },
                  { onPress: () => void run(async () => onRide(await takeCash(ride.id))), text: 'Yes, I have it' },
                ])
              }
            />
          )}
        </Card>
      )}

      {step && (
        <Card>
          {(ride.status === 'accepted' || ride.status === 'started') && (
            <SmallButton icon={icons.navigate} label="Show the way" onPress={() => openLink(wayTo(targetOf(ride)))} />
          )}
          {step.needsCode && (
            <Field
              keyboardType="number-pad"
              label={step.to === 'started' ? 'Start code' : 'Delivery code'}
              maxLength={4}
              onChangeText={(text) => setCode(text.replace(/\D/g, ''))}
              placeholder="4 digits"
              valid={code.length === 4}
              value={code}
            />
          )}
          <Problem text={error || duty.error} />
          <Button busy={busy} label={step.label} onPress={go} />
        </Card>
      )}
      {!step && <Problem text={error} />}

      <Card>
        <Stop hasNext label="Pickup" place={ride.pickup.address} />
        {ride.stops.map((stop, i) => (
          <View key={i} style={shared.line}>
            <View style={shared.fill}>
              <Stop hasNext label={`Stop ${i + 1}`} place={stop.address} />
            </View>
            {step && <Chip label="Way" onPress={() => openLink(wayTo(stop))} />}
          </View>
        ))}
        <Stop isDrop label="Drop" place={ride.drop.address} />
        <Label style={shared.muted}>
          {serviceNames[ride.service]}, {ride.vehicle}, {distance(ride.distanceMeters)}
        </Label>
        {outstation?.returnAt && (
          <Words>
            Round trip of {outstation.days} {outstation.days === 1 ? 'day' : 'days'} with {outstation.passengers}{' '}
            {outstation.passengers === 1 ? 'person' : 'people'}. Back on {showDate(outstation.returnAt)}.
          </Words>
        )}
      </Card>

      {parcel && (
        <Card title="Parcel">
          <Words>
            {parcel.goods} {parcel.weight}
          </Words>
          {parcel.note !== '' && <Words>{parcel.note}</Words>}
          {step && (
            <View style={styles.buttons}>
              <SmallButton icon={icons.phone} label={`Sender ${parcel.senderName}`} onPress={() => call(parcel.senderPhone)} />
              <SmallButton icon={icons.phone} label={`Receiver ${parcel.receiverName}`} onPress={() => call(parcel.receiverPhone)} />
            </View>
          )}
        </Card>
      )}

      <Card title={customer.name || 'Customer'}>
        {ride.rating !== null && <Words>You got {ride.rating} of 5 stars for this trip.</Words>}
        <View style={styles.buttons}>
          {step && <SmallButton icon={icons.chat} label="Message" onPress={() => open({ id: ride.id, name: 'chat' })} />}
          {step && customer.phone !== null && (
            <SmallButton icon={icons.phone} label="Call" onPress={() => call(customer.phone!)} />
          )}
          <SmallButton icon={icons.headset} label="Get help" onPress={() => open({ name: 'help', rideId: ride.id })} />
          {step && <SosButton rideId={ride.id} />}
          {canLeave && (
            <SmallButton icon={icons.x} label="Give this trip back" onPress={() => setIsLeaving(true)} tone="danger" />
          )}
        </View>
      </Card>
      {isLeaving && <GiveBack id={ride.id} onClose={() => setIsLeaving(false)} onLeft={() => onRide(null)} />}
    </>
  )
}

function GiveBack({ id, onClose, onLeft }: { id: string; onClose: () => void; onLeft: () => void }) {
  const { config } = useTaxi()
  const { busy, error, run } = useAction()
  return (
    <Sheet onClose={onClose} title="Why do you give it back?">
      <Words>We look for another driver at once.</Words>
      <Chips>
        {(config?.cancelReasons ?? ['I cannot come']).map((reason) => (
          <Chip
            disabled={busy}
            key={reason}
            label={reason}
            onPress={() =>
              void run(async () => {
                await giveBack(id, reason)
                onLeft()
              })
            }
          />
        ))}
      </Chips>
      <Problem text={error} />
    </Sheet>
  )
}

/** Tells our team at once, then offers to call the emergency number. */
export function SosButton({ rideId }: { rideId: string | null }) {
  const { config } = useTaxi()
  const { busy, run } = useAction()
  const number = config?.emergencyNumber ?? '112'
  const raise = async () => {
    const isSent = await run(async () => {
      const location = await locate().catch(() => null) // the alert matters more than the place
      await api('/mobility/driver/sos', sosSchema, { body: raiseSosSchema.parse({ location, rideId }), method: 'POST' })
    })
    Alert.alert(
      isSent ? 'Our team knows' : 'Our team could not be reached',
      `Call ${number} if you are in danger.`,
      [
        { style: 'cancel', text: 'Close' },
        { onPress: () => openLink(`tel:${number}`), text: `Call ${number}` },
      ]
    )
  }
  return (
    <SmallButton
      disabled={busy}
      icon={icons.siren}
      label="Emergency"
      onPress={() =>
        Alert.alert('Send an emergency alert?', 'Our team sees where you are and calls you.', [
          { style: 'cancel', text: 'Cancel' },
          { onPress: () => void raise(), style: 'destructive', text: 'Send alert' },
        ])
      }
      tone="danger"
    />
  )
}

const styles = StyleSheet.create({
  map: { flex: 1 },
  pay: { alignItems: 'flex-end', backgroundColor: color.tint, borderRadius: 14, flexShrink: 1, padding: 11 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
})

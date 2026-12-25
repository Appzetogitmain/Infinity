import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { RideDto, RideOfferDto } from '@shared/contracts/mobility'
import { distance, rupees, showDate } from '../../format'
import { Chip, Chips, Problem, SmallButton, Words, styles as shared } from '../../parts'
import { Appear, Button, Card, Label, color } from '../../ui'
import { useAction } from '../../useLoad'
import { icons } from './icons'
import { secondsLeft, serviceNames, specialsOf } from './model'
import { acceptOffer, askMore, refuseOffer } from './useRides'

/** Rides the driver can take now, the nearest first. */
export function Offers({
  offers,
  onAccepted,
  onChanged,
}: {
  offers: RideOfferDto[]
  onAccepted: (ride: RideDto) => void
  onChanged: () => Promise<void>
}) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const open = offers.filter(({ expiresAt }) => secondsLeft(expiresAt, now) > 0)
  if (open.length === 0) return <Words>This ride is taken or its time is over.</Words>
  return open.map((offer) => (
    <Appear key={offer.rideId}>
      <Offer now={now} offer={offer} onAccepted={onAccepted} onChanged={onChanged} />
    </Appear>
  ))
}

function Offer({
  offer,
  now,
  onAccepted,
  onChanged,
}: {
  offer: RideOfferDto
  now: number
  onAccepted: (ride: RideDto) => void
  onChanged: () => Promise<void>
}) {
  const { askedPaise, bidChoicesPaise, rideId } = offer
  const { busy, error, run } = useAction()
  const specials = specialsOf(offer)
  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action()
      await onChanged()
    })

  return (
    <Card>
      <View style={shared.line}>
        <Label style={styles.service}>
          {serviceNames[offer.service]} • {offer.vehicle}
        </Label>
        <View style={styles.time}>
          <Label style={styles.timeText}>{secondsLeft(offer.expiresAt, now)} s</Label>
        </View>
      </View>
      <View>
        <Label style={shared.big}>{rupees(offer.driverPaise)}</Label>
        <Label style={shared.muted}>
          You earn this. The customer pays {rupees(offer.totalPaise)}{' '}
          {offer.paymentMethod === 'cash' ? 'in cash' : 'online'}.
        </Label>
      </View>
      <View>
        {offer.scheduledFor !== null && (
          <View style={styles.when}>
            <Label style={shared.strong}>Pickup {showDate(offer.scheduledFor)}</Label>
          </View>
        )}
        <Stop hasNext label={`Pickup, ${distance(offer.metersToPickup)} away`} place={offer.pickup.address} />
        {offer.stops.map((stop, i) => (
          <Stop hasNext key={i} label={`Stop ${i + 1}`} place={stop.address} />
        ))}
        <Stop
          isDrop
          label={`Drop, trip of ${distance(offer.distanceMeters)}${offer.durationMinutes ? `, about ${offer.durationMinutes} min` : ''}`}
          place={offer.drop.address}
        />
      </View>
      {specials.length > 0 && (
        <View style={styles.specials}>
          {specials.map((one) => (
            <View key={one} style={styles.special}>
              <Label style={styles.specialText}>{one}</Label>
            </View>
          ))}
        </View>
      )}
      <Problem text={error} />
      {askedPaise === null ? (
        <>
          <Button
            busy={busy}
            label="Accept"
            onPress={() => void run(async () => onAccepted(await acceptOffer(rideId)))}
          />
          {bidChoicesPaise.length > 0 && (
            <>
              <Label style={shared.muted}>Or ask the customer for more</Label>
              <Chips>
                {bidChoicesPaise.map((paise) => (
                  <Chip
                    disabled={busy}
                    key={paise}
                    label={`+${rupees(paise)}`}
                    onPress={() => void change(() => askMore(rideId, paise))}
                  />
                ))}
              </Chips>
            </>
          )}
        </>
      ) : (
        <Words>You asked for {rupees(askedPaise)} more. The customer decides now.</Words>
      )}
      <SmallButton
        disabled={busy}
        icon={icons.x}
        label="Not this one"
        onPress={() => void change(() => refuseOffer(rideId))}
      />
    </Card>
  )
}

/** One place of a trip. A line joins it to the next one. */
export function Stop({ label, place, hasNext = false, isDrop = false }: { label: string; place: string; hasNext?: boolean; isDrop?: boolean }) {
  return (
    <View accessible style={styles.stop}>
      <View style={styles.rail}>
        <View style={[styles.dot, isDrop && styles.dropDot]} />
        {hasNext && <View style={styles.join} />}
      </View>
      <View style={[shared.fill, hasNext && styles.apart]}>
        <Label style={shared.muted}>{label}</Label>
        <Words style={styles.place}>{place}</Words>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  service: { color: color.amber, flexShrink: 1, fontSize: 14, fontWeight: '800' },
  time: { backgroundColor: color.night, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 5 },
  timeText: { color: color.yellow, fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '800' },
  when: { alignSelf: 'flex-start', backgroundColor: color.tint, borderRadius: 12, marginBottom: 12, paddingHorizontal: 12, paddingVertical: 8 },
  specials: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  special: { backgroundColor: color.field, borderColor: color.line, borderRadius: 12, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 6 },
  specialText: { color: color.text, fontSize: 13, fontWeight: '700' },
  place: { fontWeight: '600' },
  stop: { flexDirection: 'row', gap: 12 },
  rail: { alignItems: 'center', paddingTop: 4, width: 14 },
  dot: { borderColor: color.success, borderRadius: 7, borderWidth: 4, height: 14, width: 14 },
  dropDot: { borderColor: color.error, borderRadius: 3 },
  join: { backgroundColor: color.line, flex: 1, marginTop: 4, width: 2 },
  apart: { paddingBottom: 14 },
})

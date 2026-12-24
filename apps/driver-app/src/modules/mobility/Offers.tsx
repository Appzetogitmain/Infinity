import { useEffect, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import type { RideDto, RideOfferDto } from '@shared/contracts/mobility'
import { distance, rupees } from '../../format'
import { Chip, Chips, Problem, SmallButton, Words, styles as shared } from '../../parts'
import { Appear, Button, Card, Label, color } from '../../ui'
import { useAction } from '../../useLoad'
import { icons } from './icons'
import { secondsLeft, serviceNames } from './model'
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

  return offers
    .filter(({ expiresAt }) => secondsLeft(expiresAt, now) > 0)
    .map((offer) => (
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
      <Stop label={`Pickup, ${distance(offer.metersToPickup)} away`} place={offer.pickup.address} />
      <Stop label={`Drop, trip of ${distance(offer.distanceMeters)}`} place={offer.drop.address} />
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

export function Stop({ label, place }: { label: string; place: string }) {
  return (
    <View accessible>
      <Label style={shared.muted}>{label}</Label>
      <Words style={styles.place}>{place}</Words>
    </View>
  )
}

const styles = StyleSheet.create({
  service: { color: color.amber, flexShrink: 1, fontSize: 14, fontWeight: '800' },
  time: { backgroundColor: color.night, borderRadius: 14, paddingHorizontal: 11, paddingVertical: 5 },
  timeText: { color: color.yellow, fontSize: 14, fontVariant: ['tabular-nums'], fontWeight: '800' },
  place: { fontWeight: '600' },
})

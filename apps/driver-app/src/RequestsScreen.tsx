import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, View } from 'react-native'
import type { RideOfferDto } from '@shared/contracts/mobility'
import { DeliveryOffer } from './delivery/Offers'
import { ringKey } from './delivery/model'
import type { Delivery, Spot } from './delivery/model'
import type { Deliveries } from './delivery/useDelivery'
import type { Mode } from './mode'
import { RideOffer } from './modules/mobility/Offers'
import { icons } from './modules/mobility/icons'
import { secondsLeft } from './modules/mobility/model'
import type { Rides } from './modules/mobility/useRides'
import { Problem, useNow, usePull } from './parts'
import { Appear, Icon, Label, color } from './ui'

type Request = { key: string; ride: RideOfferDto } | { key: string; delivery: Delivery }

/** Every request the driver can take now, in the order they came. All cards are open until the driver makes one small. */
export function RequestsScreen({
  mode,
  order,
  rides,
  deliveries,
  from,
  isOnline,
}: {
  mode: Mode
  /** The keys of the requests in the order they came. */
  order: readonly string[]
  rides: Rides
  deliveries: Deliveries
  /** Where the driver is. */
  from: Spot | undefined
  isOnline: boolean
}) {
  const now = useNow()
  const pull = usePull(() => Promise.all([rides.refresh(), deliveries.refresh()]))
  const [small, setSmall] = useState<ReadonlySet<string>>(() => new Set())
  const requests: Request[] = [
    ...rides.offers.filter(({ expiresAt }) => secondsLeft(expiresAt, now) > 0).map((ride) => ({ key: ride.rideId, ride })),
    ...deliveries.offers.map((delivery) => ({ delivery, key: ringKey(delivery) })),
  ].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))
  const keys = requests.map(({ key }) => key)
  const isAllSmall = keys.length > 0 && keys.every((key) => small.has(key))
  const makeSmall = (key: string, isSmall: boolean) =>
    setSmall((before) => {
      const next = new Set(before)
      if (isSmall) next.add(key)
      else next.delete(key)
      return next
    })

  const count = requests.length
  return (
    <ScrollView contentContainerStyle={styles.content} refreshControl={pull} showsVerticalScrollIndicator={false} style={styles.page}>
      <View style={styles.top}>
        <Label accessibilityLiveRegion="polite" accessibilityRole="header" style={styles.title}>
          {count === 0 ? 'Requests' : count === 1 ? '1 request' : `${count} requests`}
        </Label>
        {count > 1 && (
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setSmall(new Set(isAllSmall ? [] : keys))} style={({ pressed }) => pressed && styles.pressed}>
            <Label style={styles.all}>{isAllSmall ? 'Open all' : 'Minimise all'}</Label>
          </Pressable>
        )}
      </View>
      <Problem text={rides.error || (mode === 'delivery' ? deliveries.error : '')} />
      {count === 0 && <Nothing isOnline={isOnline} what={mode === 'rides' ? 'ride' : 'delivery'} />}
      {requests.map((request, i) => {
        const { key } = request
        const shared = {
          above: keys.slice(0, i).join(' '),
          isSmall: small.has(key),
          now,
          onSmall: (isSmall: boolean) => makeSmall(key, isSmall),
        }
        return (
          <Appear key={key}>
            {'ride' in request ? (
              <RideOffer {...shared} offer={request.ride} onAccepted={rides.show} onChanged={rides.refresh} />
            ) : (
              <DeliveryOffer {...shared} deliveries={deliveries} from={from} offer={request.delivery} />
            )}
          </Appear>
        )
      })}
    </ScrollView>
  )
}

function Nothing({ isOnline, what }: { isOnline: boolean; what: string }) {
  return (
    <View style={styles.nothing}>
      <Icon size={32} source={icons.clock} tint={color.textMuted} />
      <Label style={styles.heading}>{isOnline ? 'No requests right now' : 'You are offline'}</Label>
      <Label numberOfLines={2} style={styles.text}>
        {isOnline ? `Your phone rings when a new ${what} comes` : 'Go online with the switch at the top to get requests'}
      </Label>
    </View>
  )
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  page: { backgroundColor: color.page, flex: 1 },
  // The tab bar lies over the last 22 points.
  content: { gap: 12, paddingBottom: 40, paddingHorizontal: 12, paddingTop: 12 },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', minHeight: 28, paddingHorizontal: 4 },
  title: { color: color.text, fontSize: 18, fontWeight: '600' },
  all: { color: color.amber, fontSize: 14, fontWeight: '500' },
  nothing: { alignItems: 'center', gap: 4, paddingHorizontal: 24, paddingVertical: 96 },
  heading: { color: color.text, fontSize: 17, fontWeight: '600', marginTop: 12 },
  text: { color: color.textMuted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
})

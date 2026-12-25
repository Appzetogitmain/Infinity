import { useEffect, useState } from 'react'
import { Animated, Easing, Image, Pressable, ScrollView, StyleSheet, View, useAnimatedValue } from 'react-native'
import { DutyProblem, OnlineTime } from './DutySwitch'
import { StreetMap } from './StreetMap'
import type { Marker } from './StreetMap'
import { DrivingVehicle, Road, vehiclePhoto } from './Vehicles'
import type { Driver } from './auth'
import { DeliveryOffers } from './delivery/Offers'
import { ringKey } from './delivery/model'
import type { Deliveries } from './delivery/useDelivery'
import { rupees } from './format'
import { drawnVehicle, takesPassengers } from './mode'
import type { Mode } from './mode'
import { Offers } from './modules/mobility/Offers'
import type { Rides } from './modules/mobility/useRides'
import { vehicleOf } from './modules/mobility/vehicles'
import { Problem, Words, usePull } from './parts'
import { Label, color } from './ui'
import type { Duty } from './useDuty'
import type { Earnings } from './useEarnings'

/** Shown until the phone has told where the driver is. */
const INDORE = [
  { latitude: 22.7, longitude: 75.83 },
  { latitude: 22.745, longitude: 75.9 },
]
const none = { count: 0, paise: 0 }

/** The same way on the other side of the driver. Fitting both keeps the driver in the middle of the map. */
const mirrored = (point: { latitude: number; longitude: number }, about: { latitude: number; longitude: number }) => ({
  latitude: 2 * about.latitude - point.latitude,
  longitude: 2 * about.longitude - point.longitude,
})

/** The map with the driver on it. The numbers of today lie over it, until a request comes up from below. */
export function HomeScreen({
  driver,
  duty,
  onDuty,
  rides,
  deliveries,
  earnings,
  mode,
}: {
  mode: Mode
  driver: Driver
  duty: Duty
  onDuty: (online: boolean) => void
  deliveries: Deliveries
  rides: Rides
  earnings: Earnings | undefined
}) {
  const { services } = driver
  const pull = usePull(() => Promise.all([rides.refresh(), deliveries.refresh()]))
  const { isOnline: online, place } = duty
  const vehicle = drawnVehicle(mode, vehicleOf(driver.vehicleType).id)
  const { today = none, week = none } = earnings ?? {}
  const hasRides = online && rides.offers.length > 0
  const hasOffers = hasRides || deliveries.offers.length > 0
  const isRides = mode === 'rides'
  const pickup = hasOffers ? (hasRides ? rides.offers[0]?.pickup : (deliveries.offers[0]?.store.location ?? undefined)) : undefined
  const markers: Marker[] = []
  if (place) {
    markers.push({ ...place, id: 'me', isActive: online, isRider: mode === 'delivery', kind: 'me', photo: vehiclePhoto[vehicle] })
  }
  if (pickup) markers.push({ ...pickup, id: 'pickup', kind: 'pickup' })
  const [covered, setCovered] = useState(0) // height of what lies over the map
  // The handle makes the requests small, to see the map. A new request opens them again.
  const asked = [...rides.offers.map((offer) => offer.rideId), ...deliveries.offers.map(ringKey)].join()
  const [smallFor, setSmallFor] = useState('')
  const isSmall = smallFor === asked
  const problem = rides.error || (isRides ? '' : deliveries.error)
  const noRides = isRides && !takesPassengers(services)

  let state = 'You are offline'
  if (duty.busy) state = 'One moment...'
  else if (hasOffers) state = 'New request'
  else if (online) state = isRides ? 'Finding rides' : 'Finding orders'

  return (
    <View style={styles.page}>
      <View style={styles.mapFrame}>
        <StreetMap
          centreAt={covered + 6}
          covered={pickup ? covered : 0}
          fit={place ? (pickup ? [place, pickup, mirrored(pickup, place)] : [place]) : INDORE}
          markers={markers}
          style={styles.fill}
        />
        <View onLayout={(e) => setCovered(e.nativeEvent.layout.height + 8)} pointerEvents="box-none" style={styles.top}>
          {!hasOffers && (
            <View style={[styles.card, styles.info]}>
              {online && <Searching />}
              <View style={styles.fill}>
                <View style={styles.row}>
                  <View style={[styles.dot, online && styles.dotOn]} />
                  <Label accessibilityLiveRegion="polite" style={styles.state}>
                    {state}
                  </Label>
                  {online && <OnlineTime since={duty.since} />}
                  <Label accessibilityLabel={`Vehicle number ${driver.vehicleNumber}`} style={styles.number}>
                    {driver.vehicleNumber}
                  </Label>
                </View>
                <View style={[styles.row, styles.sums]}>
                  <Sum label="Today" value={rupees(today.paise)} />
                  <View style={styles.divider} />
                  <Sum label={isRides ? 'Trips' : 'Deliveries'} value={String(today.count)} />
                  <View style={styles.divider} />
                  <Sum label="7 days" value={rupees(week.paise)} />
                </View>
              </View>
              {/* It drives while online and waits while offline. */}
              <View aria-hidden style={styles.vehicle}>
                {online ? (
                  <>
                    <DrivingVehicle type={vehicle} width={vehicle === 'cab' ? 92 : 80} />
                    <Road tint="#BDB7A6" />
                  </>
                ) : (
                  <Image resizeMode="contain" source={vehiclePhoto[vehicle]} style={styles.photo} />
                )}
              </View>
            </View>
          )}
          {(duty.error !== '' || problem !== '' || noRides) && (
            <View style={[styles.card, styles.banner]}>
              <DutyProblem duty={duty} onChange={onDuty} />
              <Problem text={problem} />
              {noRides && <Words>Our team has not switched on any ride service for you yet. You get no rides until then.</Words>}
            </View>
          )}
        </View>
      </View>

      {hasOffers && (
        <View style={[styles.requests, isSmall && styles.small]}>
          <Pressable
            accessibilityLabel={isSmall ? 'Show the request' : 'Show more of the map'}
            accessibilityRole="button"
            accessibilityState={{ expanded: !isSmall }}
            onPress={() => setSmallFor(isSmall ? '' : asked)}
            style={styles.grip}
          >
            <View style={styles.handle} />
          </Pressable>
          <ScrollView contentContainerStyle={styles.content} refreshControl={pull} showsVerticalScrollIndicator={false}>
            {hasRides && <Offers offers={rides.offers} onAccepted={rides.show} onChanged={rides.refresh} />}
            <DeliveryOffers deliveries={deliveries} from={place} />
          </ScrollView>
        </View>
      )}
    </View>
  )
}

/** A light that runs along the top of the card while the app waits for a request. */
function Searching() {
  const run = useAnimatedValue(0)
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(run, { duration: 1500, easing: Easing.inOut(Easing.quad), toValue: 1, useNativeDriver: true })
    )
    loop.start()
    return () => loop.stop()
  }, [run])
  return (
    <View style={styles.track}>
      <Animated.View
        style={[styles.light, { transform: [{ translateX: run.interpolate({ inputRange: [0, 1], outputRange: [-140, 440] }) }] }]}
      />
    </View>
  )
}

function Sum({ label, value }: { label: string; value: string }) {
  return (
    <View accessible style={styles.sum}>
      <Label style={styles.muted}>{label}</Label>
      <Label style={styles.value}>{value}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { backgroundColor: color.white, flex: 1 },
  mapFrame: { borderTopLeftRadius: 22, borderTopRightRadius: 22, flex: 1, overflow: 'hidden' },

  top: { gap: 8, left: 10, position: 'absolute', right: 10, top: 10 },
  card: { backgroundColor: color.white, borderRadius: 16, boxShadow: '0px 2px 10px #14130F26', overflow: 'hidden' },
  info: { alignItems: 'center', flexDirection: 'row' },
  banner: { gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingVertical: 8 },
  vehicle: { alignItems: 'center', gap: 2, justifyContent: 'center', overflow: 'hidden', paddingVertical: 6, width: 96 },
  photo: { height: 54, width: 90 },
  dot: { backgroundColor: '#9C9787', borderRadius: 4, height: 8, width: 8 },
  dotOn: { backgroundColor: color.success },
  state: { color: color.text, flex: 1, fontSize: 14, fontWeight: '600' },
  number: { color: color.textMuted, fontSize: 12, fontVariant: ['tabular-nums'], fontWeight: '500' },
  sums: { borderTopColor: color.line, borderTopWidth: 1, gap: 0, paddingHorizontal: 4, paddingVertical: 5 },
  sum: { alignItems: 'center', flex: 1, paddingHorizontal: 2 },
  muted: { color: color.textMuted, fontSize: 11 },
  value: { color: color.text, fontSize: 14, fontWeight: '600' },
  divider: { backgroundColor: color.line, height: 24, width: 1 },
  track: { backgroundColor: '#FFF0C4', height: 3, left: 0, overflow: 'hidden', position: 'absolute', right: 0, top: 0, zIndex: 1 },
  light: { backgroundColor: color.yellow, borderRadius: 2, height: 3, width: 140 },

  requests: {
    backgroundColor: color.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    boxShadow: '0px -4px 18px #14130F29',
    marginTop: -22,
    maxHeight: '76%',
    overflow: 'hidden',
  },
  small: { maxHeight: 100 },
  grip: { alignItems: 'center', height: 24, justifyContent: 'center' },
  handle: { backgroundColor: '#D8D4C8', borderRadius: 3, height: 5, width: 46 },
  // The tab bar lies over the last 22 points.
  content: { gap: 12, paddingBottom: 34, paddingHorizontal: 16, paddingTop: 4 },
})

import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Animated, Linking, Pressable, ScrollView, Share, View, useAnimatedValue, useWindowDimensions } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { rideRouteSchema, rideSchema, rideShareSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { api } from '../../api'
import { Icon, Label, color, themed } from '../../ui'
import { kindOf, useNearby } from './BookRide'
import { CancelSheet, Sos } from './RideActions'
import { Completed, Ended, Scheduled } from './RideEnd'
import { RideMap } from './RideMap'
import { Searching, SearchBar, Spinner } from './Searching'
import { decodePolyline } from './map'
import { describe, duration, isLive, linesOf, mapName, mustPay, payWords, rupees, serviceNames, showDate } from './model'
import { Avatar, Failed, Floating, Header, Loading, Plate, Side, Way, Words, box, icons, text } from './parts'
import { useTaxi } from './store'
import { messageOf, useAction, useLoad } from './useLoad'

/** Changes a ride on the server and shows it again. Says what went wrong at the top of the page. */
export type Change = (path: string, body?: object, done?: string) => Promise<boolean>

/** One ride, from the search to the review. */
export function RidePage({ id, isInFront }: { id: string; isInFront: boolean }) {
  const { back, say } = useTaxi()
  const load = useCallback(() => api(`/mobility/rides/${id}`, rideSchema), [id])
  const [isOver, setIsOver] = useState(false)
  // Often while something can happen. A finished ride does not change any more.
  const { data: ride, error, reload } = useLoad(load, !isInFront || isOver ? 0 : 4_000)
  const isDone = ride !== undefined && ride.status !== 'scheduled' && !isLive(ride.status) && !mustPay(ride)
  if (isDone !== isOver) setIsOver(isDone)

  const { busy, run } = useAction()
  const change: Change = (path, body = {}, done = '') =>
    run(async () => {
      try {
        await api(`/mobility/rides/${id}/${path}`, rideSchema, { body, method: 'POST' })
        if (done) say(done)
      } catch (e) {
        say(messageOf(e), false)
        throw e
      } finally {
        await reload()
      }
    })

  if (!ride) {
    return (
      <>
        <Header onBack={back} title="Your ride" />
        {error ? <Failed error={error} onRetry={() => void reload()} /> : <Loading />}
      </>
    )
  }
  const page = { busy, change, reload, ride }
  if (ride.status === 'scheduled') return <Scheduled {...page} />
  if (ride.status === 'completed') return <Completed {...page} />
  if (ride.status === 'cancelled') return <Ended ride={ride} />
  return <Live {...page} isInFront={isInFront} />
}

export type RideProps = { ride: RideDto; busy: boolean; change: Change; reload: () => Promise<void> }

/** The road to draw now: of the driver to the pickup, or of the trip. */
function useRoad({ id, status, driver, stops }: RideDto, isOn: boolean) {
  // Without a place of the driver the answer is the whole trip.
  const key = `${status}${driver?.location ? 1 : 0}`
  const load = useCallback(() => {
    void key // asks again when the ride moves on
    return api(`/mobility/rides/${id}/route`, rideRouteSchema)
  }, [id, key])
  const { data } = useLoad(load, isOn ? 45_000 : 0)
  const isTimed = driver?.location && (status === 'accepted' || (status === 'started' && stops.length === 0))
  return { minutes: isTimed ? (data?.minutes ?? 0) : 0, polyline: data?.polyline ?? '' }
}

/** The map fills the page. The sheet can be pulled down to see more of it. */
function Live({ ride, busy, change, isInFront }: RideProps & { isInFront: boolean }) {
  const { back } = useTaxi()
  const { top } = useSafeAreaInsets()
  const [covered, setCovered] = useState(360)
  const [looks, setLooks] = useState(0)
  const [isCancelling, setIsCancelling] = useState(false)
  const { driver, pickup, drop, stops, status } = ride
  const isSearching = status === 'searching'
  const isComing = status === 'accepted' || status === 'arriving'
  const { minutes, polyline } = useRoad(ride, isInFront)
  const near = useNearby(pickup, ride.vehicleTypeId ?? undefined, isInFront && isSearching)
  const road = decodePolyline(polyline)
  const vehicle = { imageUrl: ride.vehicleImageUrl, kind: ride.vehicleKind }
  // Before the trip starts, only the driver and the pickup matter.
  const fit = isSearching ? [pickup] : isComing && driver?.location ? [pickup, driver.location] : [pickup, ...stops, drop, ...(driver?.location ? [driver.location] : [])]
  const words = describe(ride, minutes)

  return (
    <View style={box.fill}>
      <RideMap
        bottom={covered}
        fit={fit}
        isGuess={road.length < 2}
        pins={[
          { ...pickup, id: 'pickup', kind: 'pickup', label: mapName(pickup.address) },
          ...stops.map((stop, i) => ({ ...stop, id: `stop${i}`, kind: 'stop' as const, label: `Stop ${i + 1}` })),
          { ...drop, id: 'drop', kind: 'drop', label: mapName(drop.address) },
        ]}
        road={road.length > 1 ? road : isComing ? [] : [pickup, ...stops, drop]}
        searchAround={isSearching ? pickup : undefined}
        top={top + 60}
        vehicles={[
          ...(isSearching ? near.map((one) => ({ ...one, ...vehicle, kind: ride.vehicleImageUrl ? ride.vehicleKind : kindOf(one.vehicle) })) : []),
          ...(driver?.location ? [{ ...driver.location, ...vehicle, id: 'driver' }] : []),
        ]}
        view={`${status}${looks}`}
      />
      <Floating icon={icons.chevron} label="Back" onPress={back} style={{ ...styles.back, top: top + 12 }} />
      <View style={[styles.tools, { top: top + 12 }]}>
        <Sos ride={ride} />
        <Floating icon={icons.locate} label="Show the whole trip" onPress={() => setLooks((now) => now + 1)} tint={color.brand} />
      </View>

      <LiveSheet
        head={
          isSearching ? (
            <>
              <View style={[box.row, styles.searching]}>
                <Spinner />
                <Title {...words} />
              </View>
              <SearchBar />
            </>
          ) : (
            <>
              <Title {...words} />
              {ride.startOtp && isComing && <Code code={ride.startOtp} label={ride.parcel ? 'Start code, for handing over the parcel' : 'Share this code with your driver'} />}
              {ride.dropOtp && !isComing && <Code code={ride.dropOtp} label="Delivery code, for the receiver" />}
              {driver && <Driver driver={driver} ride={ride} />}
            </>
          )
        }
        onCover={setCovered}
      >
        {isSearching ? <Searching busy={busy} change={change} hasNear={near.length > 0} ride={ride} /> : <TripCard ride={ride} />}
        <Actions onCancel={() => setIsCancelling(true)} ride={ride} />
      </LiveSheet>

      {isCancelling && ride.cancelNowPaise !== null && <CancelSheet busy={busy} change={change} onClose={() => setIsCancelling(false)} ride={ride} />}
    </View>
  )
}

const Title = ({ title, body }: { title: string; body: string }) => (
  <View accessibilityLiveRegion="polite" style={styles.titleBox}>
    <Label style={styles.title}>{title}</Label>
    <Label style={text.body}>{body}</Label>
  </View>
)

/** Rests open or low. The top part is always visible and moves the sheet. */
function LiveSheet({ head, children, onCover }: { head: ReactNode; children: ReactNode; onCover: (height: number) => void }) {
  const { height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const [full, setFull] = useState(0)
  const [headHeight, setHeadHeight] = useState(0)
  const [isLow, setIsLow] = useState(false)
  const low = Math.max(0, full - headHeight - bottom)
  const y = useAnimatedValue(0)
  const drag = useRef({ from: 0, start: 0 })

  const settle = useCallback(
    (toLow: boolean) => Animated.timing(y, { duration: 240, toValue: toLow ? low : 0, useNativeDriver: true }).start(),
    [low, y]
  )
  useEffect(() => {
    settle(isLow)
    if (full) onCover(isLow ? headHeight + bottom : full)
  }, [bottom, full, headHeight, isLow, onCover, settle])

  const pulled = ({ nativeEvent: { pageY } }: GestureResponderEvent) => pageY - drag.current.start
  const end = (event: GestureResponderEvent) => {
    const by = pulled(event)
    const next = Math.abs(by) < 6 ? !isLow : by > 40 ? true : by < -40 ? false : isLow
    if (next === isLow) settle(next)
    else setIsLow(next)
  }
  return (
    <Animated.View
      onLayout={({ nativeEvent: { layout } }) => setFull(Math.round(layout.height))}
      style={[styles.sheet, { maxHeight: Math.round(height * 0.72), transform: [{ translateY: y }] }]}
    >
      <View
        accessibilityLabel={isLow ? 'Show the ride details' : 'Show more of the map'}
        onLayout={({ nativeEvent: { layout } }) => setHeadHeight(Math.round(layout.height))}
        onResponderGrant={({ nativeEvent: { pageY } }) => {
          drag.current = { from: isLow ? low : 0, start: pageY }
        }}
        onResponderMove={(event) => y.setValue(Math.min(low, Math.max(0, drag.current.from + pulled(event))))}
        onResponderRelease={end}
        onResponderTerminate={() => settle(isLow)}
        onStartShouldSetResponder={() => true}
        style={styles.head}
      >
        <View style={styles.handle} />
        {head}
      </View>
      <ScrollView contentContainerStyle={[styles.more, { paddingBottom: bottom + 14 }]} showsVerticalScrollIndicator={false} style={styles.scroll}>
        {children}
      </ScrollView>
    </Animated.View>
  )
}

const Code = ({ label, code }: { label: string; code: string }) => (
  <View accessibilityLabel={`${label}: ${code.split('').join(' ')}`} accessible style={styles.code}>
    <Words style={styles.codeLabel}>{label}</Words>
    <Label style={styles.codeText}>{code}</Label>
  </View>
)

function Driver({ ride, driver }: { ride: RideDto; driver: NonNullable<RideDto['driver']> }) {
  const { open } = useTaxi()
  const { unread } = ride
  return (
    <View style={styles.driver}>
      <Avatar name={driver.name} size={54} />
      <View style={box.fill}>
        <View style={styles.name}>
          <Label style={styles.nameText}>{driver.name}</Label>
          {driver.rating !== null && <Rating value={driver.rating} />}
        </View>
        <View style={styles.name}>
          <Plate>{driver.vehicleNumber}</Plate>
          <Label style={styles.model}>{driver.vehicleModel || ride.vehicle}</Label>
        </View>
      </View>
      <Pressable
        accessibilityLabel={unread ? `Write to ${driver.name}, ${unread} new` : `Write to ${driver.name}`}
        accessibilityRole="button"
        onPress={() => open({ id: ride.id, name: 'chat' })}
        style={({ pressed }) => [styles.round, pressed && styles.pressed]}
      >
        <Icon size={20} source={icons.chat} tint={color.text} />
        {unread > 0 && (
          <View style={styles.unread}>
            <Label style={styles.unreadText}>{unread > 9 ? '9+' : String(unread)}</Label>
          </View>
        )}
      </Pressable>
      <Pressable
        accessibilityLabel={`Call ${driver.name}`}
        accessibilityRole="button"
        onPress={() => void Linking.openURL(`tel:+91${driver.phone}`)}
        style={({ pressed }) => [styles.round, styles.call, pressed && styles.pressed]}
      >
        <Icon size={20} source={icons.phone} tint={color.white} />
      </Pressable>
    </View>
  )
}

export const Rating = ({ value }: { value: number }) => (
  <View accessibilityLabel={`${value.toFixed(1)} of 5`} style={styles.rating}>
    <Icon size={12} source={icons.starred} tint="#F0A500" />
    <Label style={styles.ratingText}>{value.toFixed(1)}</Label>
  </View>
)

/** The places, what it costs and how it is paid. */
export function TripCard({ ride }: { ride: RideDto }) {
  const { fromBalance } = useTaxi()
  const { parcel, outstation, duePaise } = ride
  const way = ride.paymentMethod === 'cash' ? 'cash' : fromBalance.includes(ride.id) ? 'wallet' : 'online'
  const own = linesOf(ride.fare).find(([name]) => name === 'Your own price')?.[1]
  return (
    <View style={box.card}>
      <Way drop={ride.drop} pickup={ride.pickup} stops={ride.stops} />
      {parcel && (
        <Words>
          {parcel.goods} {parcel.weight}. For {parcel.receiverName}, {parcel.receiverPhone}. The {parcel.payer} pays.
        </Words>
      )}
      {outstation && (
        <Words>
          {ride.service === 'outstation' && serviceNames.outstation}, {outstation.passengers} {outstation.passengers === 1 ? 'person' : 'people'}
          {outstation.returnAt ? `. Back ${showDate(outstation.returnAt)}` : '. One way'}
        </Words>
      )}
      <View style={styles.rule} />
      {duePaise > 0 && (
        <View style={box.between}>
          <Words>Earlier cancellation fee</Words>
          <Words>{rupees(duePaise)}</Words>
        </View>
      )}
      {own ? (
        <View style={box.between}>
          <Words>Your own price</Words>
          <Words>{rupees(own)}</Words>
        </View>
      ) : null}
      <View style={box.between}>
        <Words>
          Paying via {payWords[way].toLowerCase() === 'upi / card' ? payWords[way] : payWords[way].toLowerCase()} · about {duration(ride.durationMinutes)}
        </Words>
        <Label style={styles.fare}>{rupees(ride.totalPaise)}</Label>
      </View>
    </View>
  )
}

/** Following the ride for the family, and cancelling. */
function Actions({ ride, onCancel }: { ride: RideDto; onCancel: () => void }) {
  const { say } = useTaxi()
  const { busy, run } = useAction()
  const share = () =>
    run(async () => {
      try {
        const { url } = await api(`/mobility/rides/${ride.id}/share`, rideShareSchema, { method: 'POST' })
        await Share.share({ message: `Follow my ride live: ${url}` })
      } catch (e) {
        say(messageOf(e), false)
      }
    })
  const canShare = ride.status !== 'searching'
  if (!canShare && ride.cancelNowPaise === null) return null
  return (
    <View style={box.row}>
      {canShare && <Side disabled={busy} icon={icons.share} label={busy ? 'Please wait…' : 'Share ride'} onPress={() => void share()} />}
      {ride.cancelNowPaise !== null && <Side icon={icons.close} label={ride.parcel ? 'Cancel parcel' : 'Cancel ride'} onPress={onCancel} tint={color.red} />}
    </View>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.6 },
  back: { left: 16, position: 'absolute', transform: [{ rotate: '90deg' }] },
  tools: { gap: 10, position: 'absolute', right: 16 },
  sheet: {
    backgroundColor: color.page,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    bottom: 0,
    boxShadow: '0px -4px 18px #00001A26',
    left: 0,
    position: 'absolute',
    right: 0,
  },
  head: { gap: 12, paddingBottom: 12, paddingHorizontal: 16 },
  handle: { alignSelf: 'center', backgroundColor: color.line, borderRadius: 3, height: 5, marginTop: 10, width: 44 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  more: { gap: 12, paddingHorizontal: 16 },
  searching: { gap: 14 },
  titleBox: { flexShrink: 1 },
  title: { color: color.text, fontSize: 20, fontWeight: '800', lineHeight: 27 },
  code: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 54,
    paddingHorizontal: 14,
  },
  codeLabel: { color: color.brand, flex: 1, fontWeight: '700' },
  codeText: { color: color.text, fontSize: 25, fontWeight: '800', letterSpacing: 5 },
  driver: { alignItems: 'center', backgroundColor: color.white, borderColor: color.line, borderRadius: 20, borderWidth: 1, flexDirection: 'row', gap: 10, padding: 12 },
  name: { alignItems: 'center', flexDirection: 'row', gap: 8, marginBottom: 4 },
  nameText: { color: color.text, flexShrink: 1, fontSize: 16, fontWeight: '700' },
  model: { color: color.textMuted, flexShrink: 1, fontSize: 12 },
  rating: { alignItems: 'center', flexDirection: 'row', gap: 3 },
  ratingText: { color: color.textMuted, fontSize: 12.5, fontWeight: '700' },
  round: { alignItems: 'center', backgroundColor: color.field, borderColor: color.line, borderRadius: 23, borderWidth: 1, height: 46, justifyContent: 'center', width: 46 },
  call: { backgroundColor: color.success, borderColor: color.success },
  unread: { alignItems: 'center', backgroundColor: color.red, borderRadius: 10, height: 20, justifyContent: 'center', minWidth: 20, paddingHorizontal: 5, position: 'absolute', right: -5, top: -5 },
  unreadText: { color: color.white, fontSize: 11, fontWeight: '800' },
  rule: { backgroundColor: color.line, height: 1 },
  fare: { color: color.text, fontSize: 19, fontWeight: '800' },
}))

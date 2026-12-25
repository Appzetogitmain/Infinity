import { useCallback, useEffect, useState } from 'react'
import { Animated, Easing, Pressable, View, useAnimatedValue } from 'react-native'
import { z } from 'zod'
import { rideAlternativeSchema } from '@shared/contracts/mobility'
import type { RideDto } from '@shared/contracts/mobility'
import { api } from '../../api'
import { Icon, Label, color, themed } from '../../ui'
import { payIcons } from './Checkout'
import type { Change } from './Ride'
import { Picture } from './Vehicles'
import { boostChoices, distance, payWords, rupees } from './model'
import { TextLink, Way, Words, box, icons, text } from './parts'
import { useTaxi } from './store'
import { useLoad } from './useLoad'

const alternativesSchema = z.array(rideAlternativeSchema)

function useLoop(duration: number) {
  const at = useAnimatedValue(0)
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(at, { duration, easing: Easing.linear, toValue: 1, useNativeDriver: true }))
    loop.start()
    return () => loop.stop()
  }, [at, duration])
  return at
}

export function Spinner() {
  const rotate = useLoop(1_100).interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] })
  return <Animated.View style={[styles.spinner, { transform: [{ rotate }] }]} />
}

/** A light piece that runs along a line. */
export function SearchBar() {
  const [width, setWidth] = useState(0)
  const translateX = useLoop(1_500).interpolate({ inputRange: [0, 1], outputRange: [-width * 0.4, width] })
  return (
    <View onLayout={({ nativeEvent: { layout } }) => setWidth(layout.width)} style={styles.track}>
      <Animated.View style={[styles.runner, { transform: [{ translateX }] }]} />
    </View>
  )
}

/** Seconds until a moment, counted down while it shows. */
function useSecondsTo(at: string) {
  const left = () => Math.max(0, Math.round((new Date(at).getTime() - Date.now()) / 1000))
  const [seconds, setSeconds] = useState(left)
  useEffect(() => {
    const timer = setInterval(() => setSeconds(left), 1_000)
    return () => clearInterval(timer)
  })
  return seconds
}

/** While no driver has accepted: other vehicles, prices of drivers, a higher offer and the trip. */
export function Searching({ ride, busy, change, hasNear }: { ride: RideDto; busy: boolean; change: Change; hasNear: boolean }) {
  const { fromBalance } = useTaxi()
  const [showsTrip, setShowsTrip] = useState(false)
  const [isWaiting, setIsWaiting] = useState(false)
  const load = useCallback(() => api(`/mobility/rides/${ride.id}/alternatives`, alternativesSchema), [ride.id])
  const { data: others = [] } = useLoad(load, 20_000)
  const higher = boostChoices(ride.fare.totalPaise, ride.boostPaise)
  const way = ride.paymentMethod === 'cash' ? 'cash' : fromBalance.includes(ride.id) ? 'wallet' : 'online'
  return (
    <>
      {others.length > 0 && !isWaiting && (
        <View accessibilityLiveRegion="polite" style={[styles.card, styles.others]}>
          <View>
            <Words style={text.strong}>{hasNear ? 'Other rides near you' : 'No driver nearby for your ride type'}</Words>
            <Words>These are available close to you now. Your ride changes only if you tap one.</Words>
          </View>
          {others.map((other) => (
            <View key={other.vehicleTypeId} style={box.row}>
              <Picture height={42} imageUrl={other.imageUrl} kind={other.kind} width={62} />
              <View style={box.fill}>
                <Label style={text.strong}>{other.name}</Label>
                <Label style={styles.fact}>
                  {other.etaMinutes} min away · {rupees(other.totalPaise)}
                </Label>
              </View>
              <Small
                disabled={busy}
                label="Switch"
                onPress={() => void change('switch', { expectedTotalPaise: other.totalPaise, vehicleTypeId: other.vehicleTypeId }, `Now looking for: ${other.name}`)}
              />
            </View>
          ))}
          {ride.discountPaise > 0 && <Words style={text.small}>Your promo code will be removed if you switch.</Words>}
          <View style={styles.middle}>
            <TextLink label="Keep waiting for my ride type" onPress={() => setIsWaiting(true)} tint={color.textMuted} />
          </View>
        </View>
      )}

      <View style={[box.card, box.row]}>
        <Picture height={52} imageUrl={ride.vehicleImageUrl} kind={ride.vehicleKind} width={80} />
        <View style={[box.fill, styles.drop]}>
          <Label style={text.small}>Drop</Label>
          <Words style={styles.address}>{ride.drop.address}</Words>
          <View style={styles.chip}>
            <Icon size={14} source={payIcons[way]} tint={color.textMuted} />
            <Label style={styles.chipText}>{payWords[way]}</Label>
          </View>
        </View>
        <View style={styles.line} />
        <View style={styles.price}>
          <Label style={styles.fare}>{rupees(ride.totalPaise)}</Label>
          <Label style={text.small}>Estimated fare</Label>
        </View>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showsTrip }}
        onPress={() => setShowsTrip(!showsTrip)}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
      >
        <Label style={styles.toggleText}>Trip details</Label>
        <View style={showsTrip && styles.up}>
          <Icon size={16} source={icons.chevron} tint={color.text} />
        </View>
      </Pressable>
      {showsTrip && (
        <View style={box.card}>
          <Way drop={ride.drop} names={['Pickup', 'Drop']} pickup={ride.pickup} stops={ride.stops} />
        </View>
      )}

      {ride.bids.length > 0 && (
        <View style={styles.card}>
          <Head body="Pick one, or keep waiting for a driver at your price" title="Drivers asked for a different price" />
          {ride.bids.map((bid) => (
            <Bid bid={bid} busy={busy} change={change} key={bid.driverId} />
          ))}
        </View>
      )}

      {(higher.length > 0 || ride.boostPaise > 0) && (
        <View style={styles.card}>
          <Head
            body={ride.boostPaise ? `You added ${rupees(ride.boostPaise)}` : 'Get a ride sooner'}
            title={higher.length ? 'Increase offer for faster pickup' : 'Offer is at the maximum'}
          />
          {higher.length > 0 && (
            <View style={[box.row, box.wrap]}>
              {higher.map((boostPaise) => (
                <Small disabled={busy} isWide key={boostPaise} label={`+ ${rupees(boostPaise)}`} onPress={() => void change('boost', { boostPaise })} />
              ))}
            </View>
          )}
        </View>
      )}
    </>
  )
}

const Head = ({ title, body }: { title: string; body: string }) => (
  <View style={box.row}>
    <Icon size={24} source={icons.more} tint={color.brand} />
    <View style={box.fill}>
      <Words style={text.strong}>{title}</Words>
      <Words>{body}</Words>
    </View>
  </View>
)

function Bid({ bid, busy, change }: { bid: RideDto['bids'][number]; busy: boolean; change: Change }) {
  const seconds = useSecondsTo(bid.expiresAt)
  if (seconds === 0) return null
  const facts = [bid.rating === null ? '' : `${bid.rating.toFixed(1)}★`, `${distance(bid.metersToPickup)} away`, bid.vehicleNumber, `${seconds}s left`]
  return (
    <View style={styles.bid}>
      <Words style={text.strong}>
        {rupees(bid.totalPaise)} · {bid.name}
      </Words>
      <Words>{facts.filter(Boolean).join(' · ')}</Words>
      <View style={box.row}>
        <Small disabled={busy} isQuiet isWide label="No" onPress={() => void change(`bids/${bid.driverId}/reject`)} />
        <Small disabled={busy} isWide label={`Accept ${rupees(bid.totalPaise)}`} onPress={() => void change(`bids/${bid.driverId}/accept`, {}, 'Your driver is confirmed.')} />
      </View>
    </View>
  )
}

function Small({ label, disabled, isWide = false, isQuiet = false, onPress }: { label: string; disabled: boolean; isWide?: boolean; isQuiet?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.small, isWide && styles.wide, isQuiet && styles.quiet, (pressed || disabled) && styles.pressed]}
    >
      <Label style={[styles.smallText, isQuiet && styles.quietText]}>{label}</Label>
    </Pressable>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.55 },
  spinner: { borderColor: color.line, borderRadius: 22, borderTopColor: color.brand, borderWidth: 4, height: 44, width: 44 },
  track: { backgroundColor: color.line, borderRadius: 4, height: 7, overflow: 'hidden' },
  runner: { backgroundColor: color.brand, borderRadius: 4, height: 7, width: '40%' },
  card: { backgroundColor: color.field, borderColor: color.line, borderRadius: 20, borderWidth: 1, gap: 12, padding: 14 },
  others: { backgroundColor: color.white, borderColor: color.brand, borderWidth: 1.5 },
  fact: { color: color.textMuted, fontSize: 13 },
  middle: { alignItems: 'center', paddingVertical: 4 },
  drop: { gap: 3 },
  address: { color: color.text, fontSize: 14, fontWeight: '600' },
  chip: { alignItems: 'center', alignSelf: 'flex-start', backgroundColor: color.field, borderRadius: 14, flexDirection: 'row', gap: 5, minHeight: 28, paddingHorizontal: 10 },
  chipText: { color: color.textMuted, fontSize: 12, fontWeight: '600' },
  line: { alignSelf: 'stretch', backgroundColor: color.line, width: 1 },
  price: { alignItems: 'center', maxWidth: 104 },
  fare: { color: color.text, fontSize: 24, fontWeight: '800' },
  toggle: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderColor: color.line,
    borderRadius: 24,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 46,
  },
  toggleText: { color: color.text, fontSize: 14, fontWeight: '700' },
  up: { transform: [{ rotate: '180deg' }] },
  bid: { borderTopColor: color.line, borderTopWidth: 1, gap: 6, paddingTop: 12 },
  small: { alignItems: 'center', backgroundColor: color.brand, borderRadius: 22, justifyContent: 'center', minHeight: 44, paddingHorizontal: 18 },
  wide: { flexGrow: 1 },
  smallText: { color: color.white, fontSize: 14.5, fontWeight: '700' },
  quiet: { backgroundColor: color.white, borderColor: color.line, borderWidth: 1 },
  quietText: { color: color.text },
}))

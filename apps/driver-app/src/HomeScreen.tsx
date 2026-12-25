import { useEffect, useState } from 'react'
import { Animated, Easing, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View, useAnimatedValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { DutySwitch } from './DutySwitch'
import { StreetMap } from './StreetMap'
import type { Marker } from './StreetMap'
import { DrivingVehicle, Road, vehiclePhoto } from './Vehicles'
import type { Driver } from './auth'
import { rupees } from './format'
import { Offers } from './modules/mobility/Offers'
import { icons } from './modules/mobility/icons'
import { useTaxi } from './modules/mobility/store'
import type { Rides } from './modules/mobility/useRides'
import { vehicleOf } from './modules/mobility/vehicles'
import { Problem, SmallButton, Words, usePull } from './parts'
import { Icon, Label, Plate, color } from './ui'
import type { Duty } from './useDuty'
import type { Earnings } from './useEarnings'

/** Shown until the phone has told where the driver is. */
const INDORE = [
  { latitude: 22.7, longitude: 75.83 },
  { latitude: 22.745, longitude: 75.9 },
]
const none = { count: 0, paise: 0 }

/** The map with the driver on it, and a panel to go online and take rides. */
export function HomeScreen({
  driver,
  duty,
  rides,
  earnings,
  onProfile,
}: {
  driver: Driver
  duty: Duty
  rides: Rides
  earnings: Earnings | undefined
  onProfile: () => void
}) {
  const insets = useSafeAreaInsets()
  const { open } = useTaxi()
  const { name, services } = driver
  const pull = usePull(rides.refresh)
  const { change, isOnline: online, place } = duty
  const vehicle = vehicleOf(driver.vehicleType)
  const { today = none, week = none } = earnings ?? {}
  const hasOffers = online && rides.offers.length > 0
  const pickup = hasOffers ? rides.offers[0]?.pickup : undefined
  const markers: Marker[] = []
  if (place) markers.push({ ...place, id: 'me', isActive: online, kind: 'me', photo: vehiclePhoto[vehicle.id] })
  if (pickup) markers.push({ ...pickup, id: 'pickup', kind: 'pickup' })

  return (
    <View style={styles.page}>
      <StreetMap
        fit={place ? (pickup ? [place, pickup] : [place]) : INDORE}
        covered={pickup ? insets.top + 50 : 0}
        markers={markers}
        style={styles.map}
      >
        <View pointerEvents="none" style={[styles.shade, { height: insets.top + 90 }]} />
        <View pointerEvents="box-none" style={[styles.top, { top: insets.top + 10 }]}>
          <Pressable
            accessibilityLabel="My profile"
            accessibilityRole="button"
            onPress={onProfile}
            style={({ pressed }) => [styles.round, styles.avatar, pressed && styles.pressed]}
          >
            <Text allowFontScaling={false} style={styles.initial}>
              {name.charAt(0).toUpperCase()}
            </Text>
          </Pressable>
          <View accessibilityLiveRegion="polite" style={styles.status}>
            <View style={[styles.dot, online && styles.dotOn]} />
            <Label style={styles.statusText}>{online ? 'Online' : 'Offline'}</Label>
            {online && <Timer since={duty.since} />}
          </View>
          <Pressable
            accessibilityLabel="Safety"
            accessibilityRole="button"
            onPress={() => open({ name: 'safety' })}
            style={({ pressed }) => [styles.round, pressed && styles.pressed]}
          >
            <Icon size={23} source={icons.shield} tint={color.text} />
          </Pressable>
        </View>
      </StreetMap>

      <View style={styles.panel}>
        {online && !hasOffers && <Searching />}
        <ScrollView contentContainerStyle={styles.content} refreshControl={pull} showsVerticalScrollIndicator={false}>
          <Problem text={duty.error || rides.error} />
          {duty.isLocationOff && (
            <View style={styles.help}>
              <SmallButton icon={icons.navigate} label="Phone settings" onPress={() => void Linking.openSettings()} />
              <SmallButton disabled={duty.busy} label="Try again" onPress={() => void change(true)} />
            </View>
          )}
          {hasOffers ? (
            <Offers offers={rides.offers} onAccepted={rides.show} onChanged={rides.refresh} />
          ) : (
            <View style={styles.intro}>
              <View style={styles.fill}>
                <Label style={styles.title}>{online ? 'Finding rides near you' : 'You are offline'}</Label>
                <Label style={styles.muted}>
                  {duty.busy
                    ? 'One moment...'
                    : online
                      ? 'Keep this app open'
                      : `${driver.vehicleModel || vehicle.label} is ready to go`}
                </Label>
                <View style={styles.plate}>
                  <Plate number={driver.vehicleNumber} />
                </View>
              </View>
              {online ? (
                <View aria-hidden style={styles.drive}>
                  <DrivingVehicle type={vehicle.id} width={vehicle.id === 'cab' ? 146 : 122} />
                  <Road tint="#BDB7A6" />
                </View>
              ) : (
                <Image resizeMode="contain" source={vehiclePhoto[vehicle.id]} style={styles.photo} />
              )}
            </View>
          )}
          {services.length === 0 && (
            <Words>Our team has not switched on any service for you yet. You get no rides until then.</Words>
          )}
          <DutySwitch busy={duty.busy} onChange={(next) => void change(next)} online={online} />
          <View style={styles.sums}>
            <Sum label="Today" value={rupees(today.paise)} />
            <View style={styles.divider} />
            <Sum label="Trips today" value={String(today.count)} />
            <View style={styles.divider} />
            <Sum label="Last 7 days" value={rupees(week.paise)} />
          </View>
        </ScrollView>
      </View>
    </View>
  )
}

/** A light that runs along the top of the panel while the app waits for a ride. */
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

/** Time since the driver went online: 0:05:09. */
function Timer({ since }: { since: number }) {
  const [now, setNow] = useState(since)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  const two = (value: number) => String(value).padStart(2, '0')
  return (
    <Label style={[styles.statusText, styles.time]}>
      {Math.floor(seconds / 3600)}:{two(Math.floor(seconds / 60) % 60)}:{two(seconds % 60)}
    </Label>
  )
}

function Sum({ label, value }: { label: string; value: string }) {
  return (
    <View accessible style={styles.sum}>
      <Label style={styles.value}>{value}</Label>
      <Label style={styles.muted}>{label}</Label>
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { backgroundColor: color.white, flex: 1 },
  pressed: { opacity: 0.7 },
  map: { flex: 1, minHeight: 200 },
  shade: {
    experimental_backgroundImage: 'linear-gradient(180deg, #14130FB3 0%, #14130F00 100%)',
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
  },
  top: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', left: 14, position: 'absolute', right: 14 },
  round: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 24,
    boxShadow: '0px 3px 12px #14130F4D',
    height: 48,
    justifyContent: 'center',
    width: 48,
  },
  avatar: { backgroundColor: color.yellow, borderColor: color.white, borderWidth: 2.5 },
  initial: { color: color.text, fontSize: 19, fontWeight: '900' },
  status: {
    alignItems: 'center',
    backgroundColor: color.night,
    borderRadius: 22,
    boxShadow: '0px 3px 12px #14130F4D',
    flexDirection: 'row',
    gap: 9,
    height: 44,
    paddingHorizontal: 17,
  },
  dot: { backgroundColor: '#9C9787', borderRadius: 5, height: 10, width: 10 },
  dotOn: { backgroundColor: '#3DE08F' },
  statusText: { color: color.white, fontSize: 15, fontWeight: '800' },
  time: { color: color.yellow, fontVariant: ['tabular-nums'] },

  panel: {
    backgroundColor: color.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    boxShadow: '0px -6px 24px #14130F33',
    marginTop: -24,
    maxHeight: '66%',
    overflow: 'hidden',
  },
  track: { backgroundColor: '#FFF0C4', height: 4, left: 0, overflow: 'hidden', position: 'absolute', right: 0, top: 0, zIndex: 1 },
  light: { backgroundColor: color.yellow, borderRadius: 2, height: 4, width: 140 },
  content: { gap: 16, padding: 18, paddingBottom: 38 },
  help: { flexDirection: 'row', gap: 10 },
  intro: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  title: { color: color.text, fontSize: 22, fontWeight: '800', letterSpacing: -0.3 },
  muted: { color: color.textMuted, fontSize: 13 },
  plate: { marginTop: 10 },
  photo: { height: 92, width: 146 },
  drive: { alignItems: 'center', gap: 5, overflow: 'hidden', width: 150 },
  sums: { alignItems: 'center', flexDirection: 'row' },
  sum: { alignItems: 'center', flex: 1, paddingHorizontal: 4 },
  value: { color: color.text, fontSize: 20, fontWeight: '800' },
  divider: { backgroundColor: color.line, height: 32, width: 1 },
})

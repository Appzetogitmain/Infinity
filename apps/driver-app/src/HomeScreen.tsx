/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useState } from 'react'
import {
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useAnimatedValue,
} from 'react-native'
import { DutySwitch } from './DutySwitch'
import { NightDrive, vehicleArt } from './NightDrive'
import type { Driver } from './auth'
import { rupees } from './format'
import { Offers } from './modules/mobility/Offers'
import type { Rides } from './modules/mobility/useRides'
import { vehicleOf } from './modules/mobility/vehicles'
import { Problem, Words } from './parts'
import { Appear, Card, Header, Label, Plate, color } from './ui'
import type { Duty } from './useDuty'
import type { Earnings } from './useEarnings'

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
  const { name, services } = driver
  const { change, isOnline: online } = duty
  const vehicle = vehicleOf(driver.vehicleType)
  const { count, paise } = earnings?.today ?? { count: 0, paise: 0 }
  return (
    <View style={styles.page}>
      <Header
        right={
          <Pressable
            accessibilityLabel="My profile"
            accessibilityRole="button"
            hitSlop={8}
            onPress={onProfile}
            style={({ pressed }) => [styles.avatar, pressed && styles.pressed]}
          >
            <Text allowFontScaling={false} style={styles.initial}>
              {name.charAt(0).toUpperCase()}
            </Text>
          </Pressable>
        }
        subtitle={online ? 'Drive safe. We are looking for rides.' : 'Go online when you are ready'}
        title={`Hello, ${name.split(' ')[0]}`}
      />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Appear>
          <View style={styles.duty}>
            <View style={styles.scene}>
              <Image source={require('./images/night.jpg')} style={styles.sky} />
              <NightDrive moving={online} vehicle={vehicle.id} />
              {!online && <View style={styles.dark} />}
              <Status online={online} />
              {online && <Timer since={duty.since} />}
            </View>
            <View style={styles.control}>
              <DutySwitch onChange={(next) => void change(next)} online={online} />
            </View>
          </View>
        </Appear>

        <Problem text={duty.error || rides.error} />
        {services.length === 0 && (
          <Words>Our team has not switched on any service for you yet. You get no rides until then.</Words>
        )}
        {duty.busy && <Words>One moment...</Words>}
        {online && <Offers offers={rides.offers} onAccepted={rides.show} onChanged={rides.refresh} />}

        <Appear delay={90}>
          <View style={styles.stats}>
            <Stat art={require('./images/money.png')} label="Earned today" value={rupees(paise)} />
            <Stat art={require('./images/map.png')} label="Trips today" value={String(count)} />
          </View>
        </Appear>

        <Appear delay={180}>
          <Card>
            <View style={styles.vehicle}>
              <View style={styles.vehicleText}>
                <Label style={styles.muted}>{vehicle.label}</Label>
                <Label style={styles.model}>{driver.vehicleModel || vehicle.label}</Label>
                <Plate number={driver.vehicleNumber} />
              </View>
              <Image resizeMode="contain" source={vehicleArt[vehicle.id]} style={styles.vehicleArt} />
            </View>
          </Card>
        </Appear>

        {online && <Label style={styles.test}>Keep this app open while you are online.</Label>}
      </ScrollView>
    </View>
  )
}

/** Says whether the driver is online. The dot sends out waves while it waits for rides. */
function Status({ online }: { online: boolean }) {
  const pulse = useAnimatedValue(0)
  useEffect(() => {
    if (!online) return
    const waves = Animated.loop(
      Animated.timing(pulse, {
        duration: 1600,
        easing: Easing.out(Easing.quad),
        toValue: 1,
        useNativeDriver: true,
      })
    )
    waves.start()
    return () => waves.reset()
  }, [online, pulse])
  return (
    <View accessibilityLiveRegion="polite" style={styles.status}>
      <View style={styles.dotSpace}>
        {online && (
          <Animated.View
            style={[
              styles.dot,
              styles.dotOn,
              styles.dotWave,
              {
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
                transform: [
                  { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 3] }) },
                ],
              },
            ]}
          />
        )}
        <View style={[styles.dot, online && styles.dotOn]} />
      </View>
      <Label style={styles.statusText}>{online ? 'You are online' : 'You are offline'}</Label>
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
    <View style={styles.timer}>
      <Label style={styles.statusText}>
        {Math.floor(seconds / 3600)}:{two(Math.floor(seconds / 60) % 60)}:{two(seconds % 60)}
      </Label>
    </View>
  )
}

function Stat({ art, label, value }: { art: number; label: string; value: string }) {
  return (
    <View accessible style={styles.stat}>
      <Image source={art} style={styles.statArt} />
      <View style={styles.vehicleText}>
        <Label style={styles.statValue}>{value}</Label>
        <Label style={styles.muted}>{label}</Label>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: color.page, flex: 1 },
  content: { gap: 14, padding: 16, paddingBottom: 36 },
  pressed: { opacity: 0.7 },
  avatar: {
    alignItems: 'center',
    backgroundColor: color.yellow,
    borderColor: '#FFFFFFD9',
    borderRadius: 23,
    borderWidth: 2,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  initial: { color: color.text, fontSize: 19, fontWeight: '900' },

  duty: {
    backgroundColor: color.white,
    borderRadius: 26,
    boxShadow: '0px 10px 28px #3D300026',
  },
  scene: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    height: 236,
    overflow: 'hidden',
  },
  sky: { height: 480, position: 'absolute', width: '100%' },
  dark: { backgroundColor: '#14130F66', inset: 0, position: 'absolute' },
  control: { padding: 14 },
  status: {
    alignItems: 'center',
    backgroundColor: '#14130F99',
    borderRadius: 17,
    flexDirection: 'row',
    gap: 9,
    height: 34,
    left: 14,
    paddingHorizontal: 13,
    position: 'absolute',
    top: 14,
  },
  dotSpace: { alignItems: 'center', height: 10, justifyContent: 'center', width: 10 },
  dot: { backgroundColor: '#B8B2A0', borderRadius: 5, height: 10, width: 10 },
  dotOn: { backgroundColor: '#3DE08F' },
  dotWave: { position: 'absolute' },
  statusText: {
    color: color.white,
    fontSize: 13.5,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  },
  timer: {
    backgroundColor: '#14130F99',
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    paddingHorizontal: 13,
    position: 'absolute',
    right: 14,
    top: 14,
  },

  stats: { flexDirection: 'row', gap: 12 },
  stat: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 22,
    boxShadow: '0px 6px 20px #3D300014',
    flex: 1,
    flexDirection: 'row',
    gap: 11,
    padding: 14,
  },
  statArt: { height: 40, width: 40 },
  statValue: { color: color.text, fontSize: 21, fontWeight: '800' },
  muted: { color: color.textMuted, fontSize: 12.5 },

  vehicle: { alignItems: 'center', flexDirection: 'row', gap: 12 },
  vehicleText: { flex: 1 },
  model: { color: color.text, fontSize: 18, fontWeight: '800', marginBottom: 9 },
  vehicleArt: { height: 84, width: 104 },
  test: { color: color.textMuted, fontSize: 12.5, textAlign: 'center' },
})

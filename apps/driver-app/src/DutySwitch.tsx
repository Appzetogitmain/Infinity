import { useEffect, useRef, useState } from 'react'
import { ActivityIndicator, Animated, Linking, Pressable, StyleSheet, View, useAnimatedValue } from 'react-native'
import { icons } from './modules/mobility/icons'
import { Problem, SmallButton } from './parts'
import { Label, color } from './ui'
import type { Duty } from './useDuty'

const TRACK = 46
const THUMB = 20
const PAD = 3
/** A sideways move this long is a drag of the switch. */
const DRAG = 10

/** On or off duty: a pill with the state written beside the switch. Tap it, or drag the thumb. */
export function DutySwitch({ duty, onChange }: { duty: Duty; onChange: (online: boolean) => void }) {
  const { busy, isOnline: online } = duty
  const x = useAnimatedValue(online ? TRACK - THUMB - PAD * 2 : 0)
  const start = useRef(0)
  // A browser also clicks after a drag that ends on the switch. Such a click is not a tap.
  const dragged = useRef(false)

  useEffect(() => {
    Animated.spring(x, { bounciness: 4, toValue: online ? TRACK - THUMB - PAD * 2 : 0, useNativeDriver: true }).start()
  }, [online, x])

  return (
    <View
      onMoveShouldSetResponderCapture={(e) => Math.abs(e.nativeEvent.pageX - start.current) > DRAG}
      onResponderRelease={(e) => {
        dragged.current = true
        setTimeout(() => (dragged.current = false)) // after that click
        const next = e.nativeEvent.pageX > start.current
        if (!busy && next !== online) onChange(next)
      }}
      onResponderTerminationRequest={() => false}
      onStartShouldSetResponderCapture={(e) => {
        start.current = e.nativeEvent.pageX
        return false
      }}
    >
      <Pressable
        accessibilityLabel="Online"
        accessibilityRole="switch"
        accessibilityState={{ busy, checked: online }}
        aria-checked={online}
        disabled={busy}
        hitSlop={8}
        onPress={() => !dragged.current && onChange(!online)}
        style={[styles.control, online && styles.controlOn]}
      >
        <View style={[styles.dot, online && styles.dotOn]} />
        <Label style={styles.state}>{online ? 'Online' : 'Offline'}</Label>
        <View style={[styles.track, online && styles.trackOn]}>
          <Animated.View style={[styles.thumb, { transform: [{ translateX: x }] }]}>
            {busy && <ActivityIndicator color={color.amber} size="small" />}
          </Animated.View>
        </View>
      </Pressable>
    </View>
  )
}

/** Why going online or sending the position failed, and what helps. */
export function DutyProblem({ duty, onChange }: { duty: Duty; onChange: (online: boolean) => void }) {
  return (
    <>
      <Problem text={duty.error} />
      {duty.isLocationOff && (
        <View style={styles.help}>
          <SmallButton icon={icons.navigate} label="Phone settings" onPress={() => void Linking.openSettings()} />
          <SmallButton disabled={duty.busy} label="Try again" onPress={() => onChange(true)} />
        </View>
      )}
    </>
  )
}

/** Time since the driver went online: 0:05:09. */
export function OnlineTime({ since }: { since: number }) {
  const [now, setNow] = useState(since)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - since) / 1000))
  const two = (value: number) => String(value).padStart(2, '0')
  return (
    <Label style={styles.time}>
      {Math.floor(seconds / 3600)}:{two(Math.floor(seconds / 60) % 60)}:{two(seconds % 60)}
    </Label>
  )
}

const styles = StyleSheet.create({
  control: {
    alignItems: 'center',
    backgroundColor: color.page,
    borderRadius: 22,
    flexDirection: 'row',
    gap: 7,
    height: 42,
    paddingLeft: 11,
    paddingRight: 7,
  },
  controlOn: { backgroundColor: `${color.success}1F` },
  dot: { backgroundColor: '#9C9787', borderRadius: 5, height: 9, width: 9 },
  dotOn: { backgroundColor: color.success },
  state: { color: color.text, fontSize: 14, fontWeight: '600', minWidth: 44 },
  time: { color: color.textMuted, fontSize: 11, fontVariant: ['tabular-nums'], fontWeight: '400' },
  track: { backgroundColor: '#BDB7A6', borderRadius: 16, height: THUMB + PAD * 2, justifyContent: 'center', padding: PAD, width: TRACK },
  trackOn: { backgroundColor: color.success },
  thumb: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: THUMB / 2,
    boxShadow: '0px 1px 4px #14130F4D',
    height: THUMB,
    justifyContent: 'center',
    width: THUMB,
  },
  help: { flexDirection: 'row', gap: 10 },
})

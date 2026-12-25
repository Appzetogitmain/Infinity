/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useMemo, useState } from 'react'
import { Animated, PanResponder, StyleSheet, View, useAnimatedValue } from 'react-native'
import { Icon, color } from './ui'

const TRACK = 64
const THUMB = 52
const PAD = (TRACK - THUMB) / 2
/** Share of the way that counts as a decision. A shorter slide springs back. */
const COMMIT = 0.7

/** Slide to go online or offline. A slide is hard to do by accident, unlike a tap. */
export function DutySwitch({
  online,
  busy,
  onChange,
}: {
  online: boolean
  /** The answer of the server is on its way. */
  busy: boolean
  onChange: (online: boolean) => void
}) {
  const [width, setWidth] = useState(0)
  const x = useAnimatedValue(0)
  const travel = Math.max(1, width - THUMB - PAD * 2)
  const rest = online ? travel : 0

  // The thumb waits at the new end. When the change failed, it comes back.
  useEffect(() => {
    if (busy) return
    Animated.spring(x, { bounciness: 5, toValue: rest, useNativeDriver: true }).start()
  }, [busy, rest, x])

  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, { dx }) => !busy && Math.abs(dx) > 4,
        onPanResponderMove: (_, { dx }) => x.setValue(Math.max(0, Math.min(travel, rest + dx))),
        onPanResponderRelease: (_, { dx }) => {
          if ((online ? -dx : dx) >= travel * COMMIT) {
            Animated.spring(x, { toValue: online ? 0 : travel, useNativeDriver: true }).start()
            return onChange(!online)
          }
          Animated.spring(x, { toValue: rest, useNativeDriver: true }).start()
        },
        onPanResponderTerminate: () =>
          Animated.spring(x, { toValue: rest, useNativeDriver: true }).start(),
        onPanResponderTerminationRequest: () => false,
        onStartShouldSetPanResponder: () => !busy,
      }),
    [busy, onChange, online, rest, travel, x]
  )

  const on = x.interpolate({ extrapolate: 'clamp', inputRange: [0, travel], outputRange: [0, 1] })
  const off = x.interpolate({ extrapolate: 'clamp', inputRange: [0, travel], outputRange: [1, 0] })

  return (
    <View
      accessibilityActions={[{ label: online ? 'Go offline' : 'Go online', name: 'activate' }]}
      accessibilityLabel="Online"
      accessibilityRole="switch"
      accessibilityState={{ busy, checked: online }}
      accessible
      onAccessibilityAction={() => !busy && onChange(!online)}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={styles.track}
      {...pan.panHandlers}
    >
      <Animated.View style={[styles.on, { opacity: on }]} />
      <Animated.Text style={[styles.label, styles.labelOff, { opacity: off }]}>
        {busy ? 'One moment...' : 'Slide to go online'}
      </Animated.Text>
      <Animated.Text style={[styles.label, styles.labelOn, { opacity: on }]}>
        {busy ? 'One moment...' : 'Slide to go offline'}
      </Animated.Text>
      <Animated.View style={[styles.thumb, { transform: [{ translateX: x }] }]}>
        <Animated.View
          style={{
            transform: [
              { rotate: on.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) },
            ],
          }}
        >
          <Icon
            size={24}
            source={require('./images/arrow.png')}
            tint={online ? color.success : color.text}
          />
        </Animated.View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  track: {
    backgroundColor: color.yellow,
    borderRadius: TRACK / 2,
    height: TRACK,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  on: { backgroundColor: color.success, inset: 0, position: 'absolute' },
  label: {
    color: color.white,
    fontSize: 16.5,
    fontWeight: '700',
    left: 0,
    position: 'absolute',
    right: 0,
    textAlign: 'center',
  },
  labelOff: { color: color.text, paddingLeft: THUMB + 8 },
  labelOn: { paddingRight: THUMB + 8 },
  thumb: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: THUMB / 2,
    boxShadow: '0px 3px 8px #14130F40',
    height: THUMB,
    justifyContent: 'center',
    left: PAD,
    position: 'absolute',
    width: THUMB,
  },
})

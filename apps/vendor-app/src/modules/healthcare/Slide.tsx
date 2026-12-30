import { useRef, useState } from 'react'
import { ActivityIndicator, Animated, StyleSheet, Text as NativeText, View } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { Check, ChevronsRight } from 'lucide-react-native'
import { fs } from '../../theme'
import { colors } from './parts'

const KNOB = 52
const INSET = 4
/** How much of the way counts as a yes. A tap or a short slip does nothing. */
const ENOUGH = 0.75

/** Accepts only when the knob is pulled to the other end, so a phone in a pocket accepts nothing. It goes back when `onDone` answers false. */
export function SlideToAccept({ label, busy, onDone }: { label: string; busy: boolean; onDone: () => Promise<boolean> }) {
  const [at] = useState(() => new Animated.Value(0))
  const [way, setWay] = useState(0)
  const [isDone, setDone] = useState(false)
  const from = useRef(0)
  const moved = useRef(0)
  const isOff = busy || isDone || way <= 0

  const settle = (toValue: number) => Animated.spring(at, { friction: 9, tension: 70, toValue, useNativeDriver: false }).start()
  const accept = async () => {
    if (isOff) return
    setDone(true)
    settle(way)
    if (await onDone()) return
    setDone(false)
    settle(0)
  }
  const grab = (event: GestureResponderEvent) => {
    from.current = event.nativeEvent.pageX
    moved.current = 0
  }
  const pull = (event: GestureResponderEvent) => {
    moved.current = Math.max(0, Math.min(way, event.nativeEvent.pageX - from.current))
    at.setValue(moved.current)
  }
  const letGo = () => {
    if (moved.current >= way * ENOUGH) void accept()
    else settle(0)
  }

  return (
    <View
      accessibilityActions={[{ name: 'activate' }]}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: isOff }}
      accessible
      onAccessibilityAction={() => void accept()}
      onLayout={(event) => setWay(event.nativeEvent.layout.width - KNOB - INSET * 2)}
      style={styles.track}
    >
      <Animated.View style={[styles.fill, { width: Animated.add(at, KNOB + INSET * 2) }]} />
      <Animated.Text numberOfLines={1} style={[styles.label, { opacity: way > 0 ? at.interpolate({ inputRange: [0, way * 0.7], outputRange: [1, 0], extrapolate: 'clamp' }) : 1 }]}>{label}</Animated.Text>
      {isDone && <NativeText style={[styles.label, styles.labelDone]}>Accepting…</NativeText>}
      <Animated.View
        onMoveShouldSetResponder={() => !isOff}
        onResponderGrant={grab}
        onResponderMove={pull}
        onResponderRelease={letGo}
        onResponderTerminate={() => settle(0)}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponder={() => !isOff}
        style={[styles.knob, { transform: [{ translateX: at }] }]}
        testID="slide-knob"
      >
        {busy ? <ActivityIndicator color={colors.primary} size="small" /> : isDone ? <Check color={colors.primary} size={24} strokeWidth={3} /> : <ChevronsRight color={colors.primary} size={26} strokeWidth={2.5} />}
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  track: { backgroundColor: colors.primary, borderRadius: (KNOB + INSET * 2) / 2, height: KNOB + INSET * 2, justifyContent: 'center', overflow: 'hidden' },
  fill: { backgroundColor: '#3E82F7', borderRadius: (KNOB + INSET * 2) / 2, bottom: 0, left: 0, position: 'absolute', top: 0 },
  label: { color: colors.white, fontSize: fs.section, fontWeight: '700', left: KNOB + INSET * 2, position: 'absolute', right: INSET * 4, textAlign: 'center' },
  labelDone: { left: 0, right: KNOB },
  knob: { alignItems: 'center', backgroundColor: colors.white, borderRadius: KNOB / 2, height: KNOB, justifyContent: 'center', left: INSET, position: 'absolute', top: INSET, width: KNOB },
})

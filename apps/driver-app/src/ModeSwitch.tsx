import { useEffect, useRef, useState } from 'react'
import { Animated, Pressable, StyleSheet, View, useAnimatedValue } from 'react-native'
import type { Mode } from './mode'
import { Label, color } from './ui'

const options: { id: Mode; label: string }[] = [
  { id: 'rides', label: 'Rides' },
  { id: 'delivery', label: 'Delivery' },
]
/** A shorter swipe is a tap that moved. */
const SWIPE = 30
const PAD = 4

/** The big choice in the head of the app. Tap a side, or swipe the switch itself. */
export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const [width, setWidth] = useState(0)
  const x = useAnimatedValue(0)
  const half = Math.max(0, width / 2 - PAD)

  useEffect(() => {
    Animated.spring(x, { bounciness: 5, toValue: mode === 'delivery' ? half : 0, useNativeDriver: true }).start()
  }, [half, mode, x])

  // Where the finger came down. The sides keep a tap; the switch takes over only for a sideways move.
  const start = useRef({ x: 0, y: 0 })
  // A browser also clicks after a swipe that ends on the side it began. Such a click is not a tap.
  const swiped = useRef(false)
  const moved = ({ pageX, pageY }: { pageX: number; pageY: number }) => ({ dx: pageX - start.current.x, dy: pageY - start.current.y })

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onMoveShouldSetResponderCapture={(e) => {
        const { dx, dy } = moved(e.nativeEvent)
        return Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)
      }}
      onResponderRelease={(e) => {
        swiped.current = true
        setTimeout(() => (swiped.current = false)) // after that click
        const { dx } = moved(e.nativeEvent)
        if (Math.abs(dx) >= SWIPE) onChange(dx > 0 ? 'delivery' : 'rides')
      }}
      onResponderTerminationRequest={() => false}
      onStartShouldSetResponderCapture={(e) => {
        start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY }
        return false
      }}
      style={styles.track}
    >
      {half > 0 && <Animated.View style={[styles.thumb, { transform: [{ translateX: x }], width: half }]} />}
      {options.map(({ id, label }) => (
        <Pressable
          accessibilityLabel={label}
          accessibilityRole="button"
          accessibilityState={{ selected: id === mode }}
          aria-selected={id === mode}
          key={id}
          onPress={() => !swiped.current && onChange(id)}
          style={styles.option}
        >
          <Label style={[styles.label, id === mode && styles.chosen]}>{label}</Label>
        </Pressable>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  track: { backgroundColor: color.night, borderRadius: 24, flexDirection: 'row', height: 48, padding: PAD },
  thumb: { backgroundColor: color.yellow, borderRadius: 20, bottom: PAD, left: PAD, position: 'absolute', top: PAD },
  option: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  label: { color: color.white, fontSize: 16, fontWeight: '600' },
  chosen: { color: color.text },
})

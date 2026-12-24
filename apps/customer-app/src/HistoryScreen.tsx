/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Animated, StyleSheet, View } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { RevealScreen, rise } from './RevealScreen'
import { Button, Empty } from './ui'

// TODO: the backend cannot list a customer's orders yet (backend/src/core/orders), so everyone has
// an empty history. The list comes with it.
/** Opens below the tab bar, which stays visible. */
export function HistoryScreen({
  from,
  onClose,
  onServices,
}: {
  from: { x: number; y: number }
  onClose: () => void
  onServices: (event: GestureResponderEvent) => void
}) {
  return (
    <RevealScreen from={from} modal={false} onClose={onClose} title="History">
      {(during) => (
        <Animated.View style={rise(during, 0.45)}>
          <Empty
            icon={require('./images/history.png')}
            text="Your rides, orders and bookings will show here"
            title="No bookings yet"
          />
          <View style={styles.button}>
            <Button label="Explore Services" onPress={onServices} />
          </View>
        </Animated.View>
      )}
    </RevealScreen>
  )
}

const styles = StyleSheet.create({
  button: { alignSelf: 'center', marginTop: 24, width: 230 },
})

/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { refresh, useNetInfo } from '@react-native-community/netinfo'
import { useEffect, useState } from 'react'
import { Animated, Easing, Linking, View, useAnimatedValue } from 'react-native'
import { emergencyNumbers } from '@shared/contracts/healthcare'
import { Appear, Button, Icon, Text, color, themed, tone } from './ui'

/** Covers the app while there is no internet and leaves by itself when it returns. */
export function OfflineScreen() {
  const { isConnected, isInternetReachable } = useNetInfo()
  const offline = isConnected === false || isInternetReachable === false
  const [shown, setShown] = useState(false)
  const pulse = useAnimatedValue(0)

  // Changing from Wi-Fi to mobile data drops the connection for a moment, so wait before showing.
  useEffect(() => {
    const timer = setTimeout(() => setShown(offline), offline ? 1500 : 0)
    return () => clearTimeout(timer)
  }, [offline])

  useEffect(() => {
    if (!shown) return
    const waves = Animated.loop(
      Animated.timing(pulse, {
        duration: 2200,
        easing: Easing.out(Easing.quad),
        toValue: 1,
        useNativeDriver: true,
      })
    )
    waves.start()
    return () => waves.reset()
  }, [pulse, shown])

  if (!shown) return null
  return (
    <View accessibilityViewIsModal style={styles.screen}>
      <Appear>
        <View style={styles.signal}>
          <Animated.View
            style={[
              styles.wave,
              {
                opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
                transform: [
                  { scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.7] }) },
                ],
              },
            ]}
          />
          <View style={styles.badge}>
            <Icon source={require('./images/wifi-off.png')} size={56} tint={color.brand} />
          </View>
        </View>
      </Appear>
      <Appear delay={90}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={styles.title}>
          No Internet Connection
        </Text>
        <Text maxFontSizeMultiplier={1.3} style={styles.text}>
          Please check your Wi-Fi or mobile data. The app will continue as soon as you are back
          online.
        </Text>
      </Appear>
      <View style={styles.action}>
        <Button
          icon={require('./images/refresh.png')}
          label="Try Again"
          onPress={() => void refresh()}
        />
        {/* Calls need no internet, and this page covers every other one. */}
        {emergencyNumbers.map(({ number, name }) => (
          <Button icon={require('./images/phone-call.png')} key={number} label={`${name}: call ${number}`} onPress={() => void Linking.openURL(`tel:${number}`).catch(() => {})} />
        ))}
      </View>
    </View>
  )
}

const styles = themed(() => ({
  screen: {
    backgroundColor: color.page,
    inset: 0,
    justifyContent: 'center',
    padding: 32,
    position: 'absolute',
  },
  signal: { alignItems: 'center', height: 190, justifyContent: 'center' },
  wave: {
    backgroundColor: tone('#A5E3D4'),
    borderRadius: 60,
    height: 120,
    position: 'absolute',
    width: 120,
  },
  badge: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 60,
    boxShadow: `0px 12px 30px ${color.brand}33`,
    height: 120,
    justifyContent: 'center',
    width: 120,
  },
  title: { color: '#00002B', fontSize: 23, fontWeight: '800', textAlign: 'center' },
  text: {
    color: color.textMuted,
    fontSize: 14.5,
    lineHeight: 21,
    marginTop: 8,
    textAlign: 'center',
  },
  action: { gap: 12, marginTop: 28 },
}))

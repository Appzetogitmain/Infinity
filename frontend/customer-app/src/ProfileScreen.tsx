/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect } from 'react'
import {
  Alert,
  Animated,
  BackHandler,
  Easing,
  Image,
  Pressable,
  StatusBar,
  StyleSheet,
  View,
  useAnimatedValue,
  useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { showPhone } from './auth'
import type { User } from './auth'
import { Icon, Label, Reveal, color } from './ui'

/** Grows out of the photo that was tapped (`from`) and closes back into it. */
export function ProfileScreen({
  user,
  from,
  onClose,
  onLogout,
}: {
  user: User
  from: { x: number; y: number }
  onClose: () => void
  onLogout: () => void
}) {
  const insets = useSafeAreaInsets()
  const { height } = useWindowDimensions()
  const open = useAnimatedValue(0)

  useEffect(() => {
    Animated.timing(open, {
      duration: 760,
      easing: Easing.out(Easing.quad),
      toValue: 1,
      useNativeDriver: true,
    }).start()
  }, [open])

  const close = () =>
    Animated.timing(open, { duration: 420, toValue: 0, useNativeDriver: true }).start(onClose)

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close()
      return true
    })
    return () => back.remove()
  })

  const askLogout = () =>
    Alert.alert(
      'Log out?',
      'You will need your mobile number and an OTP to log in again.',
      [
        { style: 'cancel', text: 'Cancel' },
        { onPress: onLogout, style: 'destructive', text: 'Log Out' },
      ],
      { cancelable: true }
    )

  /** Value of one part while the page opens from `start` to `end`. */
  const during = (start: number, end: number, outputRange: number[]) =>
    open.interpolate({
      extrapolate: 'clamp',
      inputRange: outputRange.map((_, i) => start + ((end - start) * i) / (outputRange.length - 1)),
      outputRange,
    })
  const rise = (start: number) => ({
    opacity: during(start, start + 0.3, [0, 1]),
    transform: [{ translateY: during(start, start + 0.3, [22, 0]) }],
  })

  return (
    <View accessibilityViewIsModal style={styles.screen}>
      <StatusBar barStyle="light-content" />
      <Reveal at={during(0, 0.55, [0, 1])} x={from.x} y={from.y} />
      <Animated.Image
        source={require('./images/login.jpg')}
        style={[styles.background, { opacity: during(0.4, 0.6, [0, 1]) }]}
      />

      <Animated.View style={[styles.bar, { marginTop: insets.top }, rise(0.4)]}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          hitSlop={8}
          onPress={close}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <Icon source={require('./images/chevron.png')} size={27} tint={color.white} />
        </Pressable>
        <Label accessibilityRole="header" style={styles.heading}>
          My Profile
        </Label>
        <View style={styles.balance} />
      </Animated.View>

      <View style={styles.person}>
        <Animated.View
          style={[
            styles.photo,
            {
              opacity: during(0.35, 0.5, [0, 1]),
              transform: [{ scale: during(0.35, 0.85, [0.3, 1.1, 1]) }],
            },
          ]}
        >
          <Image source={require('./images/glow.png')} style={styles.glow} tintColor="#C9A6FF" />
          <View style={[styles.ring, styles.outerRing]} />
          <View style={styles.ring} />
          <Image source={require('./images/avatar.jpg')} style={styles.avatar} />
        </Animated.View>
        <Animated.View style={rise(0.5)}>
          <Label style={styles.name}>{user.name}</Label>
        </Animated.View>
        <Animated.View style={rise(0.58)}>
          <Label style={styles.phone}>+91 {showPhone(user.phone)}</Label>
        </Animated.View>
      </View>

      <Animated.View
        style={[
          styles.sheet,
          {
            paddingBottom: insets.bottom + 18,
            transform: [{ translateY: during(0.35, 1, [height / 2, 0]) }],
          },
        ]}
      >
        <Row icon={require('./images/person.png')} label="Full name" value={user.name} />
        <Row
          icon={require('./images/phone.png')}
          label="Mobile number"
          value={`+91 ${showPhone(user.phone)}`}
        />
        <Pressable
          accessibilityRole="button"
          onPress={askLogout}
          style={({ pressed }) => [styles.logout, pressed && styles.pressed]}
        >
          <Icon source={require('./images/logout.png')} size={20} tint={color.error} />
          <Label style={styles.logoutText}>Log Out</Label>
        </Pressable>
      </Animated.View>
    </View>
  )
}

function Row({ icon, label, value }: { icon: number; label: string; value: string }) {
  return (
    <View accessible style={styles.row}>
      <View style={styles.tile}>
        <Icon source={icon} size={21} tint={color.purple} />
      </View>
      <View style={styles.rowText}>
        <Label style={styles.label}>{label}</Label>
        <Label style={styles.value}>{value}</Label>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { inset: 0, overflow: 'hidden', position: 'absolute' },
  background: { height: '100%', position: 'absolute', width: '100%' },
  pressed: { opacity: 0.7 },

  bar: {
    alignItems: 'center',
    flexDirection: 'row',
    height: 56,
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  back: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF26',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    transform: [{ rotate: '90deg' }],
    width: 40,
  },
  balance: { width: 40 }, // keeps the title in the middle
  heading: { color: color.white, fontSize: 18, fontWeight: '700' },

  person: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 24 },
  // Shrinks on short phones, so the name and number stay above the sheet.
  photo: {
    alignItems: 'center',
    flexShrink: 1,
    height: 210,
    justifyContent: 'center',
    width: 210,
  },
  glow: { height: 330, position: 'absolute', width: 330 },
  ring: {
    borderColor: '#FFFFFF52',
    borderRadius: 78,
    borderWidth: 1.2,
    height: 156,
    position: 'absolute',
    width: 156,
  },
  outerRing: { borderColor: '#FFFFFF29', borderRadius: 104, height: 208, width: 208 },
  avatar: {
    borderColor: color.white,
    borderRadius: 60,
    borderWidth: 4,
    height: 120,
    width: 120,
  },
  name: { color: color.white, fontSize: 26, fontWeight: '800', textAlign: 'center' },
  phone: { color: '#DCCFFF', fontSize: 15, letterSpacing: 0.4, textAlign: 'center' },

  sheet: {
    backgroundColor: color.white,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    boxShadow: '0px -10px 30px #1B056640',
    gap: 10,
    paddingHorizontal: 24,
    paddingTop: 24,
  },
  row: {
    alignItems: 'center',
    backgroundColor: color.field,
    borderColor: color.line,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 14,
    padding: 11,
  },
  tile: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 14,
    boxShadow: `0px 3px 10px ${color.purple}1F`,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  rowText: { flex: 1 },
  label: { color: color.textMuted, fontSize: 12.5 },
  value: { color: '#00002B', fontSize: 16, fontWeight: '700' },
  logout: {
    alignItems: 'center',
    backgroundColor: '#FDEBF0',
    borderRadius: 18,
    flexDirection: 'row',
    gap: 9,
    height: 56,
    justifyContent: 'center',
    marginTop: 8,
  },
  logoutText: { color: color.error, fontSize: 16.5, fontWeight: '700' },
})

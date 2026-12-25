/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Pressable, StatusBar, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { DutyProblem, DutySwitch } from './DutySwitch'
import { ModeSwitch } from './ModeSwitch'
import type { Mode } from './mode'
import { Icon, Label, color } from './ui'
import type { Duty } from './useDuty'

const bell = require('./images/bell.png') as number
const bellOff = require('./images/bell-off.png') as number

/** The head of every tab: who is here, on or off duty, the bell, and below them Rides or Delivery. */
export function TopBar({
  name,
  duty,
  mode,
  showProblem,
  onDuty,
  onMode,
  onProfile,
  isAlerting,
  onAlerts,
}: {
  name: string
  duty: Duty
  mode: Mode
  /** False where the page itself tells why going online failed. */
  showProblem: boolean
  onDuty: (online: boolean) => void
  onMode: (mode: Mode) => void
  onProfile: () => void
  /** Whether new requests ring. */
  isAlerting: boolean
  onAlerts: () => void
}) {
  const { top } = useSafeAreaInsets()
  const isNarrow = useWindowDimensions().width < 380 // the name needs the room

  return (
    <View style={[styles.bar, { paddingTop: top + 8 }, isNarrow && styles.tight]}>
      {/* The bar is light, like the headers of the pages under it. */}
      <StatusBar barStyle="dark-content" />
      <View style={[styles.row, isNarrow && styles.close]}>
        <Pressable
          accessibilityLabel="My profile"
          accessibilityRole="button"
          onPress={onProfile}
          style={({ pressed }) => [styles.avatar, isNarrow && styles.smallAvatar, pressed && styles.pressed]}
        >
          <Text allowFontScaling={false} style={styles.initial}>
            {name.charAt(0).toUpperCase()}
          </Text>
        </Pressable>
        <View style={styles.who}>
          <Label style={styles.hello}>
            Hello, <Text style={styles.name}>{name.trim().split(' ')[0]}</Text>
            {!isNarrow && ' 👋'}
          </Label>
          <Label style={styles.role}>{mode === 'delivery' ? 'Delivery Partner' : 'Ride Partner'}</Label>
        </View>
        <DutySwitch duty={duty} onChange={onDuty} />
        <Pressable
          accessibilityLabel="Notifications"
          accessibilityRole="switch"
          accessibilityState={{ checked: isAlerting }}
          aria-checked={isAlerting}
          hitSlop={6}
          onPress={onAlerts}
          style={({ pressed }) => [styles.bell, pressed && styles.pressed]}
        >
          <Icon size={26} source={isAlerting ? bell : bellOff} tint={isAlerting ? color.text : color.textMuted} />
        </Pressable>
      </View>
      {showProblem && <DutyProblem duty={duty} onChange={onDuty} />}
      <ModeSwitch mode={mode} onChange={onMode} />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { backgroundColor: color.white, gap: 10, paddingBottom: 10, paddingHorizontal: 14, zIndex: 1 },
  row: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  pressed: { opacity: 0.7 },
  avatar: {
    alignItems: 'center',
    backgroundColor: color.tint,
    borderColor: color.yellow,
    borderRadius: 25,
    borderWidth: 2.5,
    height: 50,
    justifyContent: 'center',
    width: 50,
  },
  initial: { color: color.text, fontSize: 19, fontWeight: '700' },
  who: { flex: 1 },
  hello: { color: color.text, fontSize: 16 },
  name: { fontWeight: '700' },
  tight: { paddingHorizontal: 10 },
  close: { gap: 7 },
  smallAvatar: { height: 42, width: 42 },
  role: { color: color.textMuted, fontSize: 13 },
  bell: { alignItems: 'center', height: 40, justifyContent: 'center', width: 30 },
})

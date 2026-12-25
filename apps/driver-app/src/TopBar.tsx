import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { DutyProblem, DutySwitch } from './DutySwitch'
import { ModeSwitch } from './ModeSwitch'
import type { Mode } from './mode'
import { icons } from './modules/mobility/icons'
import { Icon, color } from './ui'
import type { Duty } from './useDuty'

/** The head of every tab: profile, on or off duty, safety, and below them Rides or Delivery. */
export function TopBar({
  name,
  duty,
  mode,
  showProblem,
  onDuty,
  onMode,
  onProfile,
  onSafety,
}: {
  name: string
  duty: Duty
  mode: Mode
  /** False where the page itself tells why going online failed. */
  showProblem: boolean
  onDuty: (online: boolean) => void
  onMode: (mode: Mode) => void
  onProfile: () => void
  onSafety: () => void
}) {
  const { top } = useSafeAreaInsets()

  return (
    <View style={[styles.bar, { paddingTop: top + 8 }]}>
      {/* The bar is light, like the headers of the pages under it. */}
      <StatusBar barStyle="dark-content" />
      <View style={styles.row}>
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
        <DutySwitch duty={duty} onChange={onDuty} />
        <Pressable
          accessibilityLabel="Safety"
          accessibilityRole="button"
          onPress={onSafety}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
        >
          <Icon size={22} source={icons.shield} tint={color.text} />
        </Pressable>
      </View>
      {showProblem && <DutyProblem duty={duty} onChange={onDuty} />}
      <ModeSwitch mode={mode} onChange={onMode} />
    </View>
  )
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: color.white,
    borderBottomColor: color.line,
    borderBottomWidth: 1,
    gap: 8,
    paddingBottom: 10,
    paddingHorizontal: 14,
    zIndex: 1,
  },
  row: { alignItems: 'center', flexDirection: 'row', gap: 12, justifyContent: 'space-between' },
  pressed: { opacity: 0.7 },
  round: {
    alignItems: 'center',
    backgroundColor: color.page,
    borderRadius: 22,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  avatar: { backgroundColor: color.yellow },
  initial: { color: color.text, fontSize: 17, fontWeight: '700' },
})

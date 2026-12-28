import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { barOf } from './model'
import { Icon, Label, Press, color, icons } from './parts'
import { useBeauty } from './store'

const tabs = [
  { icon: icons.house, iconOn: icons.home, label: 'Home', name: 'home' },
  { icon: icons.calendar, iconOn: icons.calendar, label: 'Bookings', name: 'visits' },
  { icon: icons.bag, iconOn: icons.bag, label: 'Shop', name: 'market' },
  { icon: icons.person, iconOn: icons.person, label: 'Profile', name: 'profile' },
] as const

/** The bar at the bottom of every page to look around. Booking and other steps have the whole screen. */
export function NavBar() {
  const { pages, home, reset } = useBeauty()
  const { bottom } = useSafeAreaInsets()
  const now = barOf(pages)
  if (!now) return null
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: bottom }]}>
      {tabs.map(({ icon, iconOn, label, name }) => {
        const on = name === now.tab
        return (
          <Press accessibilityLabel={label} accessibilityRole="tab" accessibilityState={{ selected: on }} disabled={on && now.isRoot} key={name} onPress={() => (name === 'home' ? home() : reset({ name }))} style={styles.tab}>
            <Icon size={21} source={on ? iconOn : icon} tint={on ? color.brand : color.navy} />
            <Label style={[styles.label, on && styles.on]}>{label}</Label>
            {on && <View style={styles.line} />}
          </Press>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { backgroundColor: color.white, borderTopLeftRadius: 24, borderTopRightRadius: 24, boxShadow: '0px -4px 14px #12152B14', flexDirection: 'row' },
  tab: { alignItems: 'center', flex: 1, gap: 3, height: 60, justifyContent: 'center' },
  label: { color: color.tab, fontSize: 11, fontWeight: '600', lineHeight: 14 },
  on: { color: color.brand, fontWeight: '800' },
  line: { backgroundColor: color.brand, borderRadius: 2, bottom: 2, height: 3, position: 'absolute', width: 30 },
})

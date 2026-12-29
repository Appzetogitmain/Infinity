import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Press, icons } from '../../kit/parts'
import { Icon, Label, color, themed } from '../../ui'
import { useLaundry } from './store'

const tabs = [
  { icon: icons.house, label: 'Home', name: 'home' }, { icon: icons.receipt, label: 'Orders', name: 'orders' }, { icon: icons.clock, label: 'Plans', name: 'plans' }, { icon: icons.heart, label: 'Saved', name: 'saved' },
] as const

/** Home, Orders, Plans and Saved. The account is in the app around it. Steps of a booking have the whole screen. */
export function NavBar() {
  const { pages, home, reset } = useLaundry()
  const { bottom } = useSafeAreaInsets()
  const last = pages.at(-1)
  if (pages.length > 1) return null
  const now = !last ? 'home' : last.name === 'orders' || last.name === 'plans' ? last.name : last.name === 'shops' && last.only === 'saved' ? 'saved' : undefined
  if (!now) return null
  const go = (name: (typeof tabs)[number]['name']) => (name === 'home' ? home() : name === 'saved' ? reset({ name: 'shops', only: 'saved', title: 'Saved shops' }) : reset({ name }))
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: bottom }]}>
      {tabs.map(({ icon, label, name }) => (
        <Press accessibilityLabel={label} accessibilityRole="tab" accessibilityState={{ selected: name === now }} disabled={name === now} key={name} onPress={() => go(name)} style={styles.tab}>
          <Icon size={21} source={icon} tint={name === now ? color.purple : color.tab} />
          <Label style={[styles.label, name === now && styles.on]}>{label}</Label>
        </Press>
      ))}
    </View>
  )
}
const styles = themed(() => ({
  bar: { backgroundColor: color.white, borderTopColor: color.line, borderTopWidth: 1, flexDirection: 'row' },
  tab: { alignItems: 'center', flex: 1, gap: 3, height: 58, justifyContent: 'center' },
  label: { color: color.tab, fontSize: 11, fontWeight: '600' },
  on: { color: color.purple, fontWeight: '800' },
}))

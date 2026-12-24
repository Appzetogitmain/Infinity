/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { Pressable } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { spacing } from '@shared/tokens'
import { Icon, Label, color, themed, tone } from './ui'

/** Without the space for the phone's own buttons below it. */
export const tabBarHeight = 60

const tabs = [
  { page: 'home', name: 'Home', icon: require('./images/home.png') },
  { page: 'services', name: 'Services', icon: require('./images/services.png') },
  { page: 'history', name: 'History', icon: require('./images/history.png') },
  { page: 'profile', name: 'Profile', icon: require('./images/person.png') },
] as const

export function TabBar({
  current,
  onOpen,
}: {
  current: 'history' | 'home' | 'services'
  onOpen: (page: (typeof tabs)[number]['page'], event: GestureResponderEvent) => void
}) {
  return (
    <SafeAreaView edges={['bottom']} style={styles.tabBar}>
      {tabs.map(({ page, name, icon }) => {
        const active = page === current
        return (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            disabled={active}
            key={page}
            onPress={(event) => onOpen(page, event)}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <Icon source={icon} size={24} tint={active ? color.brand : color.tab} />
            <Label style={[styles.tabLabel, active && styles.tabLabelActive]}>{name}</Label>
          </Pressable>
        )
      })}
    </SafeAreaView>
  )
}

const styles = themed(() => ({
  pressed: { opacity: 0.7 },
  // Overlaps the page by its corner radius, so scrolled cards also show behind the corners.
  tabBar: {
    backgroundColor: tone('#FCFEFD'),
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    boxShadow: `0px -6px 20px ${tone('#04403A2E')}`,
    flexDirection: 'row',
    marginTop: -24,
    paddingHorizontal: spacing.sm,
  },
  tab: { alignItems: 'center', flex: 1, height: tabBarHeight, paddingTop: 10 },
  tabLabel: { color: color.tab, fontSize: 10.5, lineHeight: 14, marginTop: 4 },
  tabLabelActive: { color: color.brand, fontWeight: '700' },
}))

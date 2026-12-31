/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect } from 'react'
import { Animated, Pressable, StyleSheet, View, useAnimatedValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Mode } from './mode'
import { Icon, Label, color } from './ui'

const tabs = [
  { icon: require('./images/home-fill.png') as number, id: 'home', label: 'Feed' },
  { icon: require('./modules/mobility/images/clock.png') as number, id: 'requests', label: 'Requests' },
  { icon: require('./images/car.png') as number, id: 'trips', label: 'Trips' },
  { icon: require('./images/chart.png') as number, id: 'earnings', label: 'Earning' },
  { icon: require('./images/person.png') as number, id: 'profile', label: 'Profile' },
] as const
export type Tab = (typeof tabs)[number]['id']

/** In Delivery the second tab lists orders instead of trips. */
const orders = { icon: require('./images/clipboard.png') as number, label: 'Orders' }

export function TabBar({ tab, mode, waiting, onChange }: { tab: Tab; mode: Mode; /** Requests to answer. */ waiting: number; onChange: (tab: Tab) => void }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: bottom + 4 }]}>
      {tabs.map((item) => {
        const { icon, label } = item.id === 'trips' && mode === 'delivery' ? orders : item
        const count = item.id === 'requests' ? waiting : 0
        return <Item active={item.id === tab} count={count} icon={icon} key={item.id} label={label} onPress={() => onChange(item.id)} />
      })}
    </View>
  )
}

function Item({
  active,
  count,
  icon,
  label,
  onPress,
}: {
  active: boolean
  /** Shown in a badge when it is not 0. */
  count: number
  icon: number
  label: string
  onPress: () => void
}) {
  const on = useAnimatedValue(active ? 1 : 0)
  useEffect(() => {
    Animated.spring(on, { friction: 7, tension: 90, toValue: active ? 1 : 0, useNativeDriver: true }).start()
  }, [active, on])
  const tint = active ? color.amber : color.text
  return (
    <Pressable
      accessibilityLabel={count ? `${label}, ${count} waiting` : label}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.tab}
    >
      <Animated.View style={[styles.pill, { opacity: on, transform: [{ scaleX: on }] }]} />
      <View>
        <Icon size={25} source={icon} tint={tint} />
        {count > 0 && (
          <View style={styles.badge}>
            <Label style={styles.badgeText}>{count > 9 ? '9+' : count}</Label>
          </View>
        )}
      </View>
      <Label style={[styles.label, { color: tint }, active && styles.labelActive]}>{label}</Label>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  // Overlaps the page by its corner radius, so the page also shows behind the corners.
  bar: {
    backgroundColor: color.white,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    boxShadow: '0px -4px 18px #3D30001A',
    flexDirection: 'row',
    marginTop: -22,
    paddingHorizontal: 8,
    paddingTop: 8,
  },
  tab: { alignItems: 'center', flex: 1, gap: 3, justifyContent: 'center', minHeight: 56 },
  // Cream behind the whole chosen tab.
  pill: { backgroundColor: `${color.yellow}2E`, borderRadius: 18, bottom: 0, left: 6, position: 'absolute', right: 6, top: 0 },
  badge: { alignItems: 'center', backgroundColor: color.error, borderRadius: 10, height: 20, justifyContent: 'center', minWidth: 20, paddingHorizontal: 5, position: 'absolute', right: -12, top: -6 },
  badgeText: { color: color.white, fontSize: 12, fontWeight: '700' },
  label: { fontSize: 12, fontWeight: '500' },
  labelActive: { fontWeight: '700' },
})

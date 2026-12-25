/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect } from 'react'
import { Animated, Pressable, StyleSheet, View, useAnimatedValue } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Mode } from './mode'
import { icons } from './modules/mobility/icons'
import { Icon, Label, color } from './ui'

const tabs = [
  { icon: require('./images/home.png') as number, id: 'home', label: 'Home' },
  { icon: require('./images/car.png') as number, id: 'trips', label: 'Trips' },
  { icon: require('./images/wallet.png') as number, id: 'earnings', label: 'Earnings' },
  { icon: require('./images/person.png') as number, id: 'profile', label: 'Profile' },
] as const
export type Tab = (typeof tabs)[number]['id']

/** In Delivery the second tab lists orders instead of trips. */
const orders = { icon: icons.package, label: 'Orders' }

export function TabBar({ tab, mode, onChange }: { tab: Tab; mode: Mode; onChange: (tab: Tab) => void }) {
  const { bottom } = useSafeAreaInsets()
  return (
    <View accessibilityRole="tablist" style={[styles.bar, { paddingBottom: bottom + 4 }]}>
      {tabs.map((item) => {
        const { icon, label } = item.id === 'trips' && mode === 'delivery' ? orders : item
        return <Item active={item.id === tab} icon={icon} key={item.id} label={label} onPress={() => onChange(item.id)} />
      })}
    </View>
  )
}

function Item({
  active,
  icon,
  label,
  onPress,
}: {
  active: boolean
  icon: number
  label: string
  onPress: () => void
}) {
  const on = useAnimatedValue(active ? 1 : 0)
  useEffect(() => {
    Animated.spring(on, { friction: 7, tension: 90, toValue: active ? 1 : 0, useNativeDriver: true }).start()
  }, [active, on])
  const tint = active ? color.amber : color.textMuted
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.tab}
    >
      <View style={styles.iconSpace}>
        <Animated.View style={[styles.pill, { opacity: on, transform: [{ scaleX: on }] }]} />
        <Icon size={23} source={icon} tint={tint} />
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
  tab: { alignItems: 'center', flex: 1, gap: 2, minHeight: 52 },
  iconSpace: { alignItems: 'center', height: 32, justifyContent: 'center', width: 60 },
  pill: { backgroundColor: color.tint, borderRadius: 16, inset: 0, position: 'absolute' },
  label: { fontSize: 11.5, fontWeight: '500' },
  labelActive: { fontWeight: '600' },
})

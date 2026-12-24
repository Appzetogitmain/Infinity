import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Animated, Easing, Pressable, StyleSheet, Text, View, useAnimatedValue } from 'react-native'
import type { DimensionValue, GestureResponderEvent, PressableProps, StyleProp, ViewStyle } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { icons } from '../../kit/parts'
import { Appear, Icon, Label, color } from '../../ui'
import { countOf, rupees, totalOf } from './model'
import { useFood } from './store'

export * from '../../kit/parts'

/** Soft colours that go with the purple of the app. */
export const tint = { purple: '#ECE7FC', green: '#E5F7EF', greenText: '#0B7A4B', red: '#FDEBEF', dark: '#1D1B3A' }

const foodColor: Record<string, [string, string]> = {
  veg: [color.success, 'Vegetarian'],
  egg: ['#D08700', 'Contains egg'],
  non_veg: [color.error, 'Non-vegetarian'],
}
/** The square mark on Indian food packs. */
export function FoodMark({ type }: { type: string }) {
  const [shade, name] = foodColor[type] ?? [color.error, 'Non-vegetarian']
  return (
    <View accessibilityLabel={name} accessible style={[styles.mark, { borderColor: shade }]}>
      <View style={[styles.markDot, { backgroundColor: shade }]} />
    </View>
  )
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable)

/** Something to tap that gets a little smaller under the finger. `bounce` springs back, for "add" buttons. */
export function Press({
  style,
  bounce = false,
  onPress,
  children,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & { style?: StyleProp<ViewStyle>; bounce?: boolean; children?: ReactNode }) {
  const scale = useAnimatedValue(1)
  const bounced = useRef(0)
  const to = (toValue: number, duration: number) =>
    Animated.timing(scale, { duration, toValue, useNativeDriver: true }).start()
  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...props}
      onPress={(event: GestureResponderEvent) => {
        if (bounce) {
          bounced.current = Date.now()
          Animated.sequence([
            Animated.timing(scale, { duration: 70, toValue: 0.8, useNativeDriver: true }),
            Animated.spring(scale, { friction: 4, tension: 220, toValue: 1, useNativeDriver: true }),
          ]).start()
        }
        onPress?.(event)
      }}
      onPressIn={() => to(0.96, 90)}
      onPressOut={() => {
        if (Date.now() - bounced.current > 400) to(1, 120)
      }}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  )
}

/** A grey block in the shape of what is loading, with light moving over it. */
export function Skeleton({
  width = '100%',
  height,
  radius = 16,
  style,
}: {
  width?: DimensionValue
  height: number
  radius?: number
  style?: StyleProp<ViewStyle>
}) {
  const at = useAnimatedValue(0)
  const [wide, setWide] = useState(0)
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(at, { duration: 1200, easing: Easing.inOut(Easing.quad), toValue: 1, useNativeDriver: true })
    )
    loop.start()
    return () => loop.stop()
  }, [at])
  const band = Math.max(wide * 0.6, 60)
  return (
    <View
      aria-hidden
      onLayout={(event) => setWide(event.nativeEvent.layout.width)}
      style={[styles.skeleton, { borderRadius: radius, height, width }, style]}
    >
      {wide > 0 && (
        <Animated.View
          style={[
            styles.shine,
            {
              transform: [
                { translateX: at.interpolate({ inputRange: [0, 1], outputRange: [-band, wide] }) },
                { skewX: '-20deg' },
              ],
              width: band,
            },
          ]}
        />
      )}
    </View>
  )
}

/** Blocks shown while a page of cards loads. */
export const SkeletonList = ({ heights }: { heights: number[] }) => (
  <View accessibilityLabel="Loading" accessible style={styles.skeletons}>
    {heights.map((height, i) => (
      <Skeleton height={height} key={i} radius={22} />
    ))}
  </View>
)

/** The round cart bar, always in reach at the bottom while there is something in the cart. */
export function CartBar() {
  const { cart, open } = useFood()
  const { bottom } = useSafeAreaInsets()
  const lines = cart?.lines ?? []
  const count = countOf(lines)
  const bump = useAnimatedValue(1)
  const pop = useAnimatedValue(1)

  useEffect(() => {
    if (!count) return
    const spring = (value: Animated.Value, peak: number) =>
      Animated.sequence([
        Animated.timing(value, { duration: 100, toValue: peak, useNativeDriver: true }),
        Animated.spring(value, { friction: 4, tension: 200, toValue: 1, useNativeDriver: true }),
      ])
    Animated.parallel([spring(bump, 1.03), spring(pop, 1.6)]).start()
  }, [bump, count, pop])

  if (!count) return null
  const names = lines.map((line) => (line.quantity > 1 ? `${line.name} ×${line.quantity}` : line.name)).join(', ')
  const about = `${count} ${count === 1 ? 'item' : 'items'} • ${rupees(totalOf(lines))}`
  return (
    <Animated.View style={[styles.cartHost, { bottom: bottom + 12, transform: [{ scale: bump }] }]}>
      <Press accessibilityLabel={`View cart, ${about}`} onPress={() => open({ name: 'cart' })} style={styles.cartBar}>
        <View style={styles.cartSheen} />
        <View style={styles.cartThumb}>
          <Icon size={20} source={icons.bag} tint={color.white} />
          <Animated.View style={[styles.cartBadge, { transform: [{ scale: pop }] }]}>
            <Text maxFontSizeMultiplier={1} style={styles.cartBadgeText}>
              {count > 99 ? '99+' : count}
            </Text>
          </Animated.View>
        </View>
        <View style={styles.fill}>
          <Label adjustsFontSizeToFit={false} style={styles.cartTitle}>
            {names || cart?.restaurantName}
          </Label>
          <Appear key={about}>
            <Label style={styles.cartSub}>{about}</Label>
          </Appear>
        </View>
        <View style={styles.cartGo}>
          <Label style={styles.cartGoText}>View cart</Label>
          <View style={styles.right}>
            <Icon size={15} source={icons.chevron} tint={color.purple} />
          </View>
        </View>
      </Press>
    </Animated.View>
  )
}

/** A small switch with its name before it. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const at = useAnimatedValue(on ? 1 : 0)
  useEffect(() => {
    Animated.timing(at, { duration: 160, toValue: on ? 1 : 0, useNativeDriver: true }).start()
  }, [at, on])
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      hitSlop={8}
      onPress={() => onChange(!on)}
      style={styles.switchRow}
    >
      <Label style={[styles.switchText, on && { color: tint.greenText }]}>{label}</Label>
      <View style={[styles.switch, on && styles.switchOn]}>
        <Animated.View
          style={[styles.knob, { transform: [{ translateX: at.interpolate({ inputRange: [0, 1], outputRange: [0, 14] }) }] }]}
        />
      </View>
    </Pressable>
  )
}

/** An icon on a soft square, at the start of a row. */
export function Tile({ icon, size = 40, shade = tint.purple, ink = color.purple }: { icon: number; size?: number; shade?: string; ink?: string }) {
  return (
    <View style={[styles.tile, { backgroundColor: shade, borderRadius: size * 0.3, height: size, width: size }]}>
      <Icon size={size * 0.5} source={icon} tint={ink} />
    </View>
  )
}

/** The name of a part of a page, with its icon and an optional link at the end. */
export function SectionTitle({ icon, title, right }: { icon?: number; title: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      {icon !== undefined && <Icon size={18} source={icon} tint={color.purple} />}
      <Label accessibilityRole="header" style={styles.sectionName}>
        {title}
      </Label>
      {right}
    </View>
  )
}

/** A status in a soft pill with a dot. */
export function StatusPill({ label, tone }: { label: string; tone: 'live' | 'done' | 'off' }) {
  const [ink, shade] = { live: [color.purple, tint.purple], done: [tint.greenText, tint.green], off: [color.error, tint.red] }[tone]
  return (
    <View style={[styles.statusPill, { backgroundColor: shade }]}>
      <View style={[styles.statusDot, { backgroundColor: ink }]} />
      <Label style={[styles.statusText, { color: ink }]}>{label}</Label>
    </View>
  )
}

/** How far an order is, from top to bottom. `step` is the one it has reached. */
export function Timeline({ names, step }: { names: readonly string[]; step: number }) {
  return (
    <View>
      {names.map((name, i) => {
        const isDone = i < step
        const isNow = i === step
        return (
          <View accessibilityLabel={`${name}${isDone ? ', done' : isNow ? ', now' : ''}`} accessible key={name} style={styles.stage}>
            <View style={styles.stageRail}>
              <View style={[styles.stageDot, isDone && styles.stageDone, isNow && styles.stageNow]}>
                {(isDone || isNow) && <Icon size={12} source={icons.check} tint={color.white} />}
              </View>
              {i < names.length - 1 && <View style={[styles.stageLine, isDone && styles.stageLineDone]} />}
            </View>
            <Label style={[styles.stageName, isDone && styles.stageNameDone, isNow && styles.stageNameNow]}>{name}</Label>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  mark: { alignItems: 'center', borderRadius: 3, borderWidth: 1.5, height: 15, justifyContent: 'center', width: 15 },
  markDot: { borderRadius: 4, height: 7, width: 7 },

  skeleton: { backgroundColor: color.line, overflow: 'hidden' },
  shine: { backgroundColor: '#FFFFFFD9', bottom: 0, position: 'absolute', top: 0 },
  skeletons: { gap: 12, padding: 16 },

  cartHost: { left: 12, position: 'absolute', right: 12 },
  cartBar: {
    alignItems: 'center',
    backgroundColor: color.purple,
    borderColor: '#FFFFFF29',
    borderRadius: 999,
    borderWidth: 1,
    boxShadow: `0px 8px 20px -2px ${color.purple}80`,
    flexDirection: 'row',
    gap: 12,
    minHeight: 60,
    overflow: 'hidden',
    paddingLeft: 10,
    paddingRight: 8,
    paddingVertical: 8,
  },
  cartSheen: { backgroundColor: '#FFFFFF14', height: '50%', left: 0, position: 'absolute', right: 0, top: 0 },
  cartThumb: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF2E',
    borderColor: '#FFFFFFEB',
    borderRadius: 21,
    borderWidth: 2,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  cartBadge: {
    alignItems: 'center',
    backgroundColor: color.yellow,
    borderRadius: 9,
    height: 18,
    justifyContent: 'center',
    minWidth: 18,
    paddingHorizontal: 4,
    position: 'absolute',
    right: -8,
    top: -8,
  },
  cartBadgeText: { color: color.navy, fontSize: 10, fontWeight: '800' },
  cartTitle: { color: color.white, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  cartSub: { color: '#FFFFFFE6', fontSize: 12, fontWeight: '600', lineHeight: 16 },
  cartGo: {
    alignItems: 'center',
    backgroundColor: color.white,
    borderRadius: 999,
    flexDirection: 'row',
    gap: 2,
    minHeight: 44,
    paddingLeft: 16,
    paddingRight: 10,
  },
  cartGoText: { color: color.purple, fontSize: 14, fontWeight: '800' },
  right: { transform: [{ rotate: '-90deg' }] },

  switchRow: { alignItems: 'center', flexDirection: 'row', gap: 8, minHeight: 46 },
  switchText: { color: color.textMuted, fontSize: 12, fontWeight: '600' },
  switch: { backgroundColor: '#CFC8EC', borderRadius: 11, height: 22, padding: 2, width: 36 },
  switchOn: { backgroundColor: color.success },
  knob: { backgroundColor: color.white, borderRadius: 9, height: 18, width: 18 },

  tile: { alignItems: 'center', justifyContent: 'center' },
  sectionTitle: { alignItems: 'center', flexDirection: 'row', gap: 8, marginTop: 6 },
  sectionName: { color: color.text, flex: 1, fontSize: 15, fontWeight: '700' },

  statusPill: { alignItems: 'center', borderRadius: 999, flexDirection: 'row', gap: 6, paddingHorizontal: 9, paddingVertical: 5 },
  statusDot: { borderRadius: 3, height: 6, width: 6 },
  statusText: { fontSize: 11, fontWeight: '700' },

  stage: { flexDirection: 'row', gap: 10 },
  stageRail: { alignItems: 'center', width: 28 },
  stageDot: {
    alignItems: 'center',
    backgroundColor: color.line,
    borderRadius: 11,
    height: 22,
    justifyContent: 'center',
    width: 22,
  },
  stageDone: { backgroundColor: color.success },
  stageNow: { backgroundColor: color.purple, boxShadow: `0px 0px 0px 4px ${tint.purple}` },
  stageLine: { backgroundColor: color.line, height: 22, width: 2 },
  stageLineDone: { backgroundColor: color.success },
  stageName: { color: color.textMuted, flex: 1, fontSize: 14, marginTop: 2 },
  stageNameDone: { color: color.text, fontWeight: '600' },
  stageNameNow: { color: color.purple, fontWeight: '700' },
})

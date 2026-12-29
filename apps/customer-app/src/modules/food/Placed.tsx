import { useCallback, useEffect, useMemo } from 'react'
import { Animated, Easing, Pressable, StyleSheet, View, useAnimatedValue, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { foodOrderSchema } from '@shared/contracts/food'
import { api } from '../../api'
import { Icon, Label } from '../../ui'
import { describePayment, rupees } from './model'
import { box, Btn, f, icons, Skeleton, Words } from './parts'
import { useFood } from './store'
import { useLoad } from '../../kit/useLoad'

const shades = [f.red, f.gold, f.success, '#FF7AB6', '#5CC8FF']

/** Shown once, right after the order is placed. */
export function Placed({ id }: { id: string }) {
  const { back, reset } = useFood()
  const { top, bottom } = useSafeAreaInsets()
  const { height, width } = useWindowDimensions()
  const load = useCallback(() => api(`/food/orders/${id}`, foodOrderSchema), [id])
  const { data: order } = useLoad(load)
  const pop = useAnimatedValue(0)
  const fall = useAnimatedValue(0)

  useEffect(() => {
    Animated.spring(pop, { friction: 5, tension: 70, toValue: 1, useNativeDriver: true }).start()
    Animated.timing(fall, { duration: 2600, easing: Easing.out(Easing.quad), toValue: 1, useNativeDriver: true }).start()
  }, [fall, pop])

  // Bits of paper that fall once. Their places are fixed, so the page is the same every time it draws.
  const paper = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        left: ((i * 37) % 100) / 100,
        shade: shades[i % shades.length],
        size: 6 + (i % 4) * 2,
        speed: 0.6 + ((i * 13) % 7) / 10,
        turn: i % 2 ? 1 : -1,
      })),
    []
  )

  return (
    <View style={[styles.page, { paddingBottom: bottom + 16, paddingTop: top + 40 }]}>
      <View style={styles.wash} />
      {paper.map(({ left, shade, size, speed, turn }, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={[
            styles.paper,
            {
              backgroundColor: shade,
              height: size * 1.6,
              left: left * width,
              opacity: fall.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
              transform: [
                { translateY: fall.interpolate({ inputRange: [0, 1], outputRange: [-40, height * speed] }) },
                { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${turn * 540}deg`] }) },
              ],
              width: size,
            },
          ]}
        />
      ))}

      <View style={styles.middle}>
        <Animated.View style={[styles.halo, { transform: [{ scale: pop }] }]}>
          <View style={styles.ring}>
            <View style={styles.tick}>
              <Icon size={44} source={icons.check} tint={f.white} />
            </View>
          </View>
        </Animated.View>
        <Label accessibilityRole="header" style={styles.title}>
          Order placed!
        </Label>
        <Words style={styles.hint}>
          {order ? `${order.restaurant.name} has received your order.` : 'The restaurant has received your order.'}
        </Words>

        {order ? (
          <View style={styles.card}>
            {order.lines.slice(0, 4).map((line, i) => (
              <View key={i} style={box.between}>
                <Words style={styles.rowText}>
                  {line.quantity} × {line.name}
                </Words>
                <Words style={styles.rowText}>
                  {rupees(line.quantity * (line.pricePaise + line.addons.reduce((sum, a) => sum + a.pricePaise * a.quantity, 0)))}
                </Words>
              </View>
            ))}
            {order.lines.length > 4 && <Words>+ {order.lines.length - 4} more</Words>}
            <View style={styles.dashes} />
            <View style={box.between}>
              <Words>{order.isTakeaway ? 'Collect from' : 'Delivering to'}</Words>
              <Label adjustsFontSizeToFit={false} style={styles.value}>
                {order.address.line}
              </Label>
            </View>
            <View style={box.between}>
              <Words>Order</Words>
              <Label style={styles.value}>{order.number}</Label>
            </View>
            <View style={box.between}>
              <Words>Payment</Words>
              <Label style={styles.value}>{order.paymentMethod === 'wallet' ? 'Paid from wallet' : describePayment(order).state}</Label>
            </View>
            <View style={styles.dashes} />
            <View style={box.between}>
              <Label style={styles.total}>Total</Label>
              <Label style={styles.amount}>{rupees(order.bill.totalPaise)}</Label>
            </View>
          </View>
        ) : (
          <Skeleton height={190} radius={22} style={styles.loading} />
        )}
      </View>

      <Btn icon={order?.isTakeaway ? icons.bag : icons.bike} label="Track order" onPress={() => reset({ name: 'order', id })} />
      <Pressable accessibilityRole="button" onPress={back} style={({ pressed }) => [styles.home, pressed && styles.pressed]}>
        <Label style={styles.homeText}>Back to food</Label>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  page: { backgroundColor: f.page, flex: 1, paddingHorizontal: 16 },
  pressed: { opacity: 0.7 },
  wash: { backgroundColor: f.successTint, height: '45%', left: 0, opacity: 0.7, position: 'absolute', right: 0, top: 0 },
  paper: { borderRadius: 2, position: 'absolute', top: 0 },
  middle: { alignItems: 'center', flex: 1, justifyContent: 'center', paddingHorizontal: 8 },
  halo: {
    alignItems: 'center',
    backgroundColor: '#D3F2E4',
    borderRadius: 84,
    height: 168,
    justifyContent: 'center',
    width: 168,
  },
  ring: {
    alignItems: 'center',
    backgroundColor: f.successTint,
    borderColor: f.success,
    borderRadius: 64,
    borderWidth: 1,
    height: 128,
    justifyContent: 'center',
    width: 128,
  },
  tick: {
    alignItems: 'center',
    backgroundColor: f.success,
    borderRadius: 44,
    height: 88,
    justifyContent: 'center',
    width: 88,
  },
  title: { color: f.text, fontSize: 24, fontWeight: '700', marginTop: 28 },
  hint: { fontSize: 14, lineHeight: 20, marginTop: 8, textAlign: 'center' },
  card: {
    alignSelf: 'stretch',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 22,
    borderWidth: 1,
    boxShadow: '0px 4px 10px #0000000F',
    gap: 8,
    marginTop: 28,
    padding: 16,
  },
  loading: { marginTop: 28 },
  rowText: { color: f.text, flexShrink: 1, fontSize: 14 },
  value: { color: f.text, flexShrink: 1, fontSize: 14, fontWeight: '600', maxWidth: '60%' },
  dashes: { borderColor: f.line, borderStyle: 'dashed', borderTopWidth: 1, marginVertical: 4 },
  total: { color: f.text, fontSize: 16, fontWeight: '600' },
  amount: { color: f.successText, fontSize: 22, fontWeight: '800' },
  home: {
    alignItems: 'center',
    backgroundColor: f.white,
    borderColor: f.line,
    borderRadius: 26,
    borderWidth: 1,
    height: 52,
    justifyContent: 'center',
    marginTop: 8,
  },
  homeText: { color: f.text, fontSize: 15, fontWeight: '600' },
})

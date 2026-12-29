/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import type { ComponentRef } from 'react'
import { Alert, Animated, Image, Linking, Platform, StyleSheet, View, useAnimatedValue } from 'react-native'
import type { ScrollView } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { foodOrderSchema } from '@shared/contracts/food'
import type { FoodOrderDto } from '@shared/contracts/food'
import { api } from '../../api'
import { Icon, Label } from '../../ui'
import { OrderBill, OrderItems, OrderProgress } from './OrderParts'
import { mapLink } from './Dining'
import { countOfSold, rupees } from './model'
import { Arrow, box, CancelSheet, f, icons, Press, shade, Sheet, text, Words } from './parts'
import { BAR, CARD_GAP, decodeRoad, heightsOf, lastSeen, settleAt, tell, tellPayment, tellTakeaway } from './tracking'
import type { Way } from './tracking'
import { GROUND, TrackMap } from './TrackMap'
import type { Pin } from './TrackMap'

const riderFace = require('./images/rider-face.png') as number
const isWeb = Platform.OS === 'web'

export const call = (phone: string) => void Linking.openURL(`tel:${phone}`).catch(() => Alert.alert('Call this number', phone))

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })
const addressOf = ({ line, landmark, city, pincode }: FoodOrderDto['address']) => [line, landmark, `${city} ${pincode}`].filter(Boolean).join(', ')

/**
 * An order on its way: the map with the rider, the card with the time, and the order below. The map is part of the
 * page. At the top of the page it is stretched; a little further down it rests, and the page always stops at one of
 * these two. Further down the map scrolls away.
 */
export function Track({ order, error, onBack, onChanged }: { order: FoodOrderDto; error: string | undefined; onBack: () => void; onChanged: () => Promise<void> }) {
  const { bottom, top } = useSafeAreaInsets()
  const [size, setSize] = useState({ height: 0, width: 0 })
  const [card, setCard] = useState(196)
  const [isOpen, setIsOpen] = useState(false)
  const [isFollowing, setIsFollowing] = useState(true)
  const [asks, setAsks] = useState<'menu' | 'cancel'>()
  const { open, resting, travel } = heightsOf(size.height, top, card)
  const scrollY = useAnimatedValue(0)
  const page = useRef<ComponentRef<typeof ScrollView>>(null)
  const scrollTo = (y: number, animated = true) => page.current?.scrollTo({ animated, y })

  const y = useRef(0)
  const onScrolled = useEffectEvent((value: number) => {
    y.current = value
    const next = value < travel / 2
    if (next === isOpen) return
    setIsOpen(next)
    setIsFollowing(true) // the free part is another one now, so everything comes into view again
  })
  useEffect(() => {
    const id = scrollY.addListener(({ value }) => onScrolled(value))
    return () => scrollY.removeListener(id)
  }, [scrollY])

  // The page opens at rest, and stays at rest when the card gets another height.
  const rest = useEffectEvent(() => {
    if (!isOpen || y.current === 0) scrollTo(travel, false)
  })
  const wasMeasured = useRef(false)
  useEffect(() => {
    if (!size.height) return
    if (!wasMeasured.current || !isOpen) rest()
    wasMeasured.current = true
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new height moves the page
  }, [size.height, travel])
  const settle = useSettle(travel, scrollTo)

  const { driver, track, status, restaurant, address, isTakeaway } = order
  const [title, line] = isTakeaway ? tellTakeaway(status, restaurant.name) : tell(status, restaurant.name, driver?.name)
  const showWay = () => void Linking.openURL(mapLink(restaurant)).catch(() => Alert.alert('Could not open the map', restaurant.address))
  const [payTitle, payText] = tellPayment(order, rupees(order.bill.totalPaise))
  const count = countOfSold(order.lines)
  const isCooking = !['picked_up', 'reached_drop'].includes(status)
  const rider = driver ? track?.rider : null
  const seen = rider ? lastSeen(rider.at) : ''

  const road = useMemo(() => decodeRoad(track?.road ?? ''), [track?.road])
  const goal = track?.leg === 'to_restaurant' ? restaurant.location : track?.leg === 'to_customer' ? address.location : null
  const way: Way | null = rider ? { goal, rider, road: goal ? road : [] } : null
  const pins: Pin[] = [
    // Once the food left, the restaurant would only make the map smaller.
    ...(isCooking ? [{ ...restaurant.location, id: 'restaurant' as const, label: restaurant.name }] : []),
    // The address of a takeaway is the restaurant itself.
    ...(isTakeaway ? [] : [{ ...address.location, id: 'home' as const, label: address.label || 'You' }]),
  ]

  const barAt = open - CARD_GAP - card - top - BAR // the card reaches the bar here
  const white = scrollY.interpolate({ extrapolate: 'clamp', inputRange: [Math.max(travel, barAt - 50), Math.max(travel + 1, barAt)], outputRange: [0, 1] })

  return (
    <View onLayout={({ nativeEvent: { layout } }) => setSize({ height: layout.height, width: layout.width })} style={styles.page}>
      {size.height > 0 && (
        <Animated.ScrollView
          bounces={false}
          contentContainerStyle={{ paddingBottom: bottom + 24 }}
          contentOffset={{ x: 0, y: travel }}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { listener: settle.onScroll, useNativeDriver: !isWeb })}
          onTouchEnd={settle.onTouchEnd}
          onTouchStart={settle.onTouchStart}
          overScrollMode="never"
          ref={page}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          snapToEnd={false}
          snapToOffsets={[0, travel]}
        >
          <View style={[styles.map, { height: open }]}>
            <Animated.View
              style={{ height: open, transform: [{ translateY: scrollY.interpolate({ extrapolate: 'clamp', inputRange: [0, open], outputRange: [0, open / 2] }) }] }}
            >
              <TrackMap
                covered={{ bottom: card + CARD_GAP, top: top + BAR }}
                height={open}
                isFollowing={isFollowing}
                isOpen={isOpen}
                onTouched={() => setIsFollowing(false)}
                pins={pins}
                scrollY={scrollY}
                travel={travel}
                way={way}
                width={size.width}
              />
            </Animated.View>
            <View pointerEvents="none" style={styles.mapFoot} />

            {!isFollowing && (
              <Press accessibilityLabel="Show the whole way" onPress={() => setIsFollowing(true)} style={[styles.locate, { bottom: card + CARD_GAP + 12 }]}>
                <Icon size={21} source={icons.locate} tint={f.text} />
              </Press>
            )}

            <View onLayout={({ nativeEvent: { layout } }) => setCard(Math.round(layout.height))} style={styles.card}>
              <Press
                accessibilityLabel={isOpen ? 'Make the map smaller' : 'Make the map bigger'}
                hitSlop={{ bottom: 4, left: 60, right: 60, top: 10 }}
                onPress={() => scrollTo(isOpen ? travel : 0)}
                style={styles.grip}
              >
                <View style={styles.gripBar} />
              </Press>
              <View style={styles.cardTop}>
                <View accessibilityLiveRegion="polite" style={box.fill}>
                  <Words style={styles.title}>{title}</Words>
                  <Words style={styles.line}>{line}</Words>
                </View>
                {track && track.minutes !== null ? (
                  <View accessibilityLabel={`About ${track.minutes} minutes`} accessible style={styles.time}>
                    <Label style={styles.minutes}>{track.minutes}</Label>
                    <Label style={styles.mins}>{track.minutes === 1 ? 'min' : 'mins'}</Label>
                  </View>
                ) : (
                  (status === 'reached_drop' || (isTakeaway && status === 'ready_for_pickup')) && (
                    <View style={styles.time}>
                      <Icon size={30} source={isTakeaway ? icons.store : icons.house} tint={f.white} />
                    </View>
                  )
                )}
              </View>
              <View style={styles.rule} />
              <View style={box.row}>
                <View style={box.fill}>
                  <Label adjustsFontSizeToFit={false} style={styles.who}>
                    {isTakeaway ? 'You collect it' : driver ? driver.name || 'Your delivery partner' : `Delivering to ${address.label || 'you'}`}
                  </Label>
                  <Label adjustsFontSizeToFit={false} style={styles.about}>
                    {driver ? (seen || (rider ? '' : 'Live location is not available') || [driver.vehicleNumber, 'Delivery partner'].filter(Boolean).join(' · ')) : address.line}
                  </Label>
                </View>
                {isTakeaway && (
                  <Press accessibilityLabel={`Directions to ${restaurant.name}`} hitSlop={6} onPress={showWay} style={styles.way}>
                    <Icon size={18} source={icons.pin} tint={f.text} />
                    <Label style={styles.wayText}>Directions</Label>
                  </Press>
                )}
                {driver && (
                  <View style={styles.pill}>
                    <Press accessibilityLabel={`Call ${driver.name || 'your delivery partner'}`} hitSlop={6} onPress={() => call(driver.phone)} style={styles.pillCall}>
                      <Icon size={20} source={icons.phone} tint={f.text} />
                    </Press>
                    <Image source={riderFace} style={styles.face} />
                  </View>
                )}
              </View>
              {order.note !== '' && (
                <Words style={styles.note}>
                  Your note: {order.note}
                </Words>
              )}
            </View>
          </View>

          <View style={[styles.body, { minHeight: size.height - resting }]}>
            <View style={styles.pay}>
              <View style={styles.payIcon}>
                <Icon size={20} source={icons.wallet} tint={f.white} />
              </View>
              <View style={box.fill}>
                <Words style={styles.payTitle}>{payTitle}</Words>
                <Words style={text.small}>{payText}</Words>
              </View>
            </View>

            {isTakeaway && (
              <View style={styles.code}>
                <View style={box.fill}>
                  <Words style={styles.payTitle}>Order number</Words>
                  <Words style={text.small}>Say it at the restaurant to get your food.</Words>
                </View>
                <View accessibilityLabel={order.number.split('').join(' ')} accessible style={[styles.digit, styles.number]}>
                  <Label style={styles.digitText}>{order.number}</Label>
                </View>
              </View>
            )}
            {order.deliveryOtp && (
              <View style={styles.code}>
                <View style={box.fill}>
                  <Words style={styles.payTitle}>Delivery code</Words>
                  <Words style={text.small}>Tell it to the delivery partner only when you have your food.</Words>
                </View>
                <View accessibilityLabel={order.deliveryOtp.split('').join(' ')} accessible style={styles.digits}>
                  {order.deliveryOtp.split('').map((digit, i) => (
                    <View key={i} style={styles.digit}>
                      <Label style={styles.digitText}>{digit}</Label>
                    </View>
                  ))}
                </View>
              </View>
            )}

            <Label accessibilityRole="header" style={styles.section}>
              Order summary
            </Label>
            <View style={styles.summary}>
              <Place icon={icons.utensils} onCall={() => call(restaurant.phone)} text={restaurant.address} title={restaurant.name} />
              {!isTakeaway && (
                <>
                  <View style={styles.dashes} />
                  <Place icon={icons.house} text={addressOf(address)} title={`Delivering to ${address.label || 'you'}`} />
                </>
              )}
            </View>

            <OrderItems order={order} />
            <OrderProgress order={order} />
            <OrderBill order={order} total={order.paymentStatus === 'paid' ? 'Paid' : 'To pay'} />
          </View>
        </Animated.ScrollView>
      )}

      <View pointerEvents="box-none" style={styles.bar}>
        <View pointerEvents="none" style={[styles.fade, { height: top + BAR + 26 }]} />
        <Animated.View pointerEvents="none" style={[styles.white, { height: top + BAR, opacity: white }]} />
        <View pointerEvents="box-none" style={[styles.barRow, { paddingTop: top }]}>
          <Press accessibilityLabel="Back" hitSlop={6} onPress={onBack} style={styles.round}>
            <Arrow tint={f.text} to="left" />
          </Press>
          <View pointerEvents="none" style={styles.barWords}>
            <Label accessibilityRole="header" adjustsFontSizeToFit={false} style={styles.barTitle}>
              {restaurant.name}
            </Label>
            <Label style={styles.barText}>
              {timeOf(order.createdAt)} • {count} {count === 1 ? 'item' : 'items'}
            </Label>
          </View>
          <Press accessibilityLabel="More" hitSlop={6} onPress={() => setAsks('menu')} style={styles.round}>
            <View style={styles.dots}>
              {[0, 1, 2].map((i) => (
                <View key={i} style={styles.dot} />
              ))}
            </View>
          </Press>
        </View>
        {error && (
          <View accessibilityLiveRegion="polite" pointerEvents="none" style={styles.offline}>
            <Words style={styles.offlineText}>No new information. Showing what we knew last.</Words>
          </View>
        )}
      </View>

      {asks === 'menu' && (
        <Sheet onClose={() => setAsks(undefined)} title={`Order ${order.number}`}>
          <Choice icon={icons.store} label="Call the restaurant" onPress={() => call(restaurant.phone)} />
          {driver && <Choice icon={icons.phone} label="Call the delivery partner" onPress={() => call(driver.phone)} />}
          {order.next.includes('cancelled_by_customer') ? (
            <Choice icon={icons.close} isRed label="Cancel order" onPress={() => setAsks('cancel')} />
          ) : (
            <Words>This order can no longer be cancelled in the app.</Words>
          )}
        </Sheet>
      )}
      {asks === 'cancel' && (
        <CancelSheet
          label="Cancel order"
          onCancel={(why) => api(`/food/orders/${order.id}/cancel`, foodOrderSchema, { body: { reason: why }, method: 'POST' }).finally(onChanged)}
          onClose={() => setAsks(undefined)}
          reasons={reasons}
        />
      )}
    </View>
  )
}

const reasons = ['I ordered by mistake', 'I want to change my order', 'It is taking too long', 'Something else']

/**
 * A phone settles by itself (`snapToOffsets`). A browser does not know that, so there the page is moved once it
 * has been quiet for a moment and no finger is on it.
 */
function useSettle(travel: number, scrollTo: (y: number) => void) {
  const now = useRef({ isTouched: false, timer: undefined as ReturnType<typeof setTimeout> | undefined, wasOpen: false, y: travel })
  const later = () => {
    if (!isWeb) return
    const at = now.current
    clearTimeout(at.timer)
    if (at.isTouched) return
    at.timer = setTimeout(() => {
      const goal = settleAt(at.y, travel, at.wasOpen)
      at.wasOpen = goal <= 0
      if (Math.abs(goal - at.y) > 1) scrollTo(goal)
    }, 130)
  }
  useEffect(() => {
    const at = now.current
    return () => clearTimeout(at.timer)
  }, [])
  return {
    onScroll: ({ nativeEvent }: { nativeEvent: { contentOffset: { y: number } } }) => {
      now.current.y = nativeEvent.contentOffset.y
      later()
    },
    onTouchEnd: () => {
      now.current.isTouched = false
      later()
    },
    onTouchStart: () => {
      now.current.isTouched = true
      clearTimeout(now.current.timer)
    },
  }
}

const Place = ({ icon, title, text: about, onCall }: { icon: number; title: string; text: string; onCall?: () => void }) => (
  <View style={styles.place}>
    <View style={styles.placeIcon}>
      <Icon size={19} source={icon} tint={f.text} />
    </View>
    <View style={box.fill}>
      <Label adjustsFontSizeToFit={false} style={styles.payTitle}>
        {title}
      </Label>
      <Words style={text.small}>{about}</Words>
    </View>
    {onCall && (
      <Press accessibilityLabel={`Call ${title}`} hitSlop={6} onPress={onCall} style={styles.placeCall}>
        <Icon size={18} source={icons.phone} tint={f.red} />
      </Press>
    )}
  </View>
)

const Choice = ({ icon, label, onPress, isRed = false }: { icon: number; label: string; onPress: () => void; isRed?: boolean }) => (
  <Press onPress={onPress} style={styles.choice}>
    <Icon size={20} source={icon} tint={isRed ? f.danger : f.text} />
    <Label style={[styles.choiceText, isRed && { color: f.danger }]}>{label}</Label>
  </Press>
)

const styles = StyleSheet.create({
  page: { backgroundColor: f.page, flex: 1, overflow: 'hidden' },
  map: { backgroundColor: GROUND, borderBottomLeftRadius: 36, borderBottomRightRadius: 36, overflow: 'hidden' },
  // The map gets a little darker behind the card, so the card stands out.
  mapFoot: { bottom: 0, ...shade('linear-gradient(180deg, #64748B00 0%, #64748B4D 100%)'), height: 120, left: 0, position: 'absolute', right: 0 },
  locate: { alignItems: 'center', backgroundColor: f.white, borderRadius: 23, boxShadow: '0px 2px 8px #11182733', height: 46, justifyContent: 'center', position: 'absolute', right: 16, width: 46 },

  card: { backgroundColor: f.white, borderRadius: 24, bottom: CARD_GAP, boxShadow: '0px 6px 18px #11182733', left: 16, paddingBottom: 14, paddingHorizontal: 18, position: 'absolute', right: 16 },
  grip: { alignSelf: 'center', paddingBottom: 6, paddingTop: 8 },
  gripBar: { backgroundColor: f.line, borderRadius: 2, height: 4, width: 36 },
  cardTop: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 62 },
  title: { color: f.text, fontSize: 21, fontWeight: '800', letterSpacing: -0.4, lineHeight: 27 },
  line: { color: f.sub, fontSize: 14, lineHeight: 19, marginTop: 3 },
  time: { alignItems: 'center', backgroundColor: f.success, borderRadius: 18, height: 62, justifyContent: 'center', width: 62 },
  minutes: { color: f.white, fontSize: 24, fontWeight: '800', lineHeight: 28 },
  mins: { color: f.white, fontSize: 13, fontWeight: '600', lineHeight: 16 },
  rule: { backgroundColor: f.line, height: 1, marginVertical: 12 },
  who: { color: f.text, fontSize: 15, fontWeight: '700' },
  about: { color: f.sub, fontSize: 13, marginTop: 2 },
  pill: { alignItems: 'center', backgroundColor: f.chip, borderRadius: 22, flexDirection: 'row', height: 44, overflow: 'hidden', paddingRight: 10 },
  pillCall: { alignItems: 'center', height: 44, justifyContent: 'center', width: 50 },
  way: { alignItems: 'center', backgroundColor: f.chip, borderRadius: 22, flexDirection: 'row', gap: 6, height: 44, paddingHorizontal: 14 },
  wayText: { color: f.text, fontSize: 14, fontWeight: '700' },
  face: { alignSelf: 'flex-end', height: 40, width: 40 },
  note: { color: f.sub, fontSize: 13, marginTop: 10 },

  body: { gap: 14, paddingHorizontal: 16, paddingTop: 18 },
  pay: { alignItems: 'center', flexDirection: 'row', gap: 14, paddingHorizontal: 4 },
  payIcon: { alignItems: 'center', backgroundColor: f.success, borderRadius: 20, height: 40, justifyContent: 'center', width: 40 },
  payTitle: { color: f.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  code: { alignItems: 'center', backgroundColor: '#FFF9D9', borderRadius: 20, flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  digits: { flexDirection: 'row', gap: 5 },
  digit: { alignItems: 'center', backgroundColor: f.white, borderColor: f.gold, borderRadius: 9, borderWidth: 1, height: 38, justifyContent: 'center', width: 30 },
  number: { paddingHorizontal: 10, width: 'auto' },
  digitText: { color: f.text, fontSize: 20, fontWeight: '800' },
  section: { color: f.text, fontSize: 18, fontWeight: '800', letterSpacing: -0.3, marginTop: 6 },
  summary: { borderColor: f.line, borderRadius: 24, borderWidth: 1, paddingHorizontal: 14 },
  dashes: { borderColor: f.line, borderStyle: 'dashed', borderTopWidth: 1 },
  place: { alignItems: 'center', flexDirection: 'row', gap: 12, paddingVertical: 14 },
  placeIcon: { alignItems: 'center', backgroundColor: f.chip, borderRadius: 21, height: 42, justifyContent: 'center', width: 42 },
  placeCall: { alignItems: 'center', backgroundColor: f.tint, borderRadius: 20, height: 40, justifyContent: 'center', width: 46 },

  bar: { left: 0, position: 'absolute', right: 0, top: 0 },
  fade: { ...shade('linear-gradient(180deg, #FFFFFFF2 0%, #FFFFFFB3 55%, #FFFFFF00 100%)'), left: 0, position: 'absolute', right: 0, top: 0 },
  white: { backgroundColor: f.white, left: 0, position: 'absolute', right: 0, top: 0 },
  barRow: { alignItems: 'center', flexDirection: 'row', gap: 10, minHeight: BAR, paddingHorizontal: 14 },
  round: { alignItems: 'center', backgroundColor: f.white, borderRadius: 20, boxShadow: '0px 1px 5px #11182726', height: 40, justifyContent: 'center', width: 40 },
  barWords: { alignItems: 'center', flex: 1 },
  barTitle: { color: f.text, fontSize: 16, fontWeight: '700' },
  barText: { color: f.sub, fontSize: 13, marginTop: 1 },
  dots: { flexDirection: 'row', gap: 3 },
  dot: { backgroundColor: f.text, borderRadius: 2, height: 4, width: 4 },
  offline: { alignSelf: 'center', backgroundColor: f.text, borderRadius: 16, marginTop: 8, maxWidth: '90%', paddingHorizontal: 14, paddingVertical: 7 },
  offlineText: { color: f.white, fontSize: 12, fontWeight: '600' },

  choice: { alignItems: 'center', backgroundColor: f.chip, borderRadius: 16, flexDirection: 'row', gap: 12, minHeight: 52, paddingHorizontal: 16 },
  choiceText: { color: f.text, fontSize: 15, fontWeight: '600' },
})

import { useEffect, useRef, useState } from 'react'
import type { ComponentRef, ReactNode } from 'react'
import { Animated, Image, RefreshControl, ScrollView, StatusBar, StyleSheet, View, useAnimatedValue, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { groceryOrderSchema } from '@shared/contracts/grocery'
import { z } from 'zod'
import { api } from '../../api'
import { useLoad } from '../../kit/useLoad'
import voice from '../../NativeVoice'
import { upToBuilding } from '../../places'
import { Icon, Label } from '../../ui'
import { describeOrder, isLive } from './model'
import { Arrow, CartBar, LiveBar, Press, box, g, icons, useEndSpace, useStill, wash } from './parts'
import { useShop } from './shop'
import { useGrocery } from './store'
import { allTab, mint } from './tabs'
import type { TopTab } from './tabs'

/** The two lines above the search box, the search box and the tabs. */
const LINES = 60
const SEARCH = 47
const TABS = 54
/** How far the header folds up when the page scrolls: the lines go, a small space above the search box stays. */
const FOLD = LINES - 9
/** Between these two the header changes from the colours of the tab to plain mint. */
const TURN = [90, 210]

/**
 * A page of the bar at the bottom: the header with the name, the address and the search box, and the page
 * that scrolls under it. With `tabs` the header has the row of tabs and the colours of the open one.
 */
export function Screen({
  tabs,
  tab,
  onTab,
  isInFront,
  children,
}: {
  tabs?: TopTab[]
  tab?: TopTab
  onTab?: (tab: TopTab) => void
  isInFront: boolean
  children: ReactNode
}) {
  const { top } = useSafeAreaInsets()
  const { reload } = useShop()
  const space = useEndSpace()
  const scrollY = useAnimatedValue(0)
  const page = useRef<ComponentRef<typeof ScrollView>>(null)
  const [refreshing, setRefreshing] = useState(false)
  const high = top + LINES + SEARCH + (tabs ? TABS : 10)

  // Another tab starts at its top.
  const key = tab?.key
  useEffect(() => {
    page.current?.scrollTo({ animated: false, y: 0 })
  }, [key])

  const refresh = async () => {
    setRefreshing(true)
    await reload()
    setRefreshing(false)
  }
  return (
    <View style={styles.screen}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: space, paddingTop: high }}
        keyboardShouldPersistTaps="handled"
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
        ref={page}
        refreshControl={<RefreshControl colors={[g.green]} onRefresh={() => void refresh()} progressViewOffset={high} refreshing={refreshing} tintColor={g.green} />}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </Animated.ScrollView>
      <Top high={high} isInFront={isInFront} onTab={onTab} scrollY={scrollY} tab={tab} tabs={tabs} />
      {isInFront && <LiveOrder />}
      <CartBar />
    </View>
  )
}

function Top({
  high,
  scrollY,
  tabs,
  tab,
  onTab,
  isInFront,
}: {
  high: number
  scrollY: Animated.Value
  tabs?: TopTab[]
  tab?: TopTab
  onTab?: (tab: TopTab) => void
  isInFront: boolean
}) {
  const { top } = useSafeAreaInsets()
  const { address, covered, onClose, onLocation } = useGrocery()

  const between = (inputRange: number[], outputRange: number[]) => scrollY.interpolate({ extrapolate: 'clamp', inputRange, outputRange })
  const cream = between(TURN, [0, 1])

  return (
    <Animated.View pointerEvents="box-none" style={[styles.top, { height: high, transform: [{ translateY: between([0, FOLD], [0, -FOLD]) }] }]}>
      {isInFront && !covered && <StatusBar barStyle="dark-content" />}
      <Backdrop high={high} tab={tab} />
      <Animated.View pointerEvents="none" style={[styles.cream, { opacity: cream }]} />

      <Animated.View style={[styles.lines, { height: top + LINES, opacity: between([0, FOLD * 0.8], [1, 0]), paddingTop: top }]}>
        <Press accessibilityLabel="Back to home" hitSlop={12} onPress={onClose} style={styles.lead}>
          <Arrow size={18} tint={g.text} to="left" />
          <Label style={styles.title}>Grocery</Label>
        </Press>
        <Press
          accessibilityLabel={`Delivery address: ${address?.line ?? 'none yet'}. Change`}
          hitSlop={6}
          onPress={onLocation}
          style={styles.address}
        >
          <Label adjustsFontSizeToFit={false} style={styles.addressText}>
            {address ? upToBuilding(`${address.label}, ${address.line}`) : 'Add your address'}
          </Label>
          <Icon size={13} source={icons.caret} tint={g.text} />
        </Press>
      </Animated.View>

      <SearchBar cream={cream} hints={tab?.hints} isInFront={isInFront} />
      {tabs && tab && onTab && <Tabs onTab={onTab} tab={tab} tabs={tabs} />}
      <Animated.View pointerEvents="none" style={[styles.edge, { opacity: cream }]} />
    </Animated.View>
  )
}

/** The colours of the open tab. Those of the next one come over them. */
function Backdrop({ tab, high }: { tab?: TopTab; high: number }) {
  const [layers, setLayers] = useState([{ id: 0, tab }])
  const last = layers.at(-1)!
  // The list of tabs is made again whenever the admin or a store changes something.
  if (last.tab?.key !== tab?.key) setLayers([last, { id: last.id + 1, tab }])
  return layers.map((layer) => (
    <Fade key={layer.id} skip={layer.id === 0}>
      <View style={[{ height: high }, wash((layer.tab ?? allTab).shade)]}>
        {layer.tab?.picture !== undefined && <Image source={layer.tab.picture} style={styles.picture} />}
      </View>
    </Fade>
  ))
}

function Fade({ skip, children }: { skip: boolean; children: ReactNode }) {
  const shown = useAnimatedValue(skip ? 1 : 0)
  useEffect(() => {
    Animated.timing(shown, { duration: 260, toValue: 1, useNativeDriver: true }).start()
  }, [shown])
  return (
    <Animated.View pointerEvents="none" style={[styles.layer, { opacity: shown }]}>
      {children}
    </Animated.View>
  )
}

/** The white box that opens the search page, with a microphone where the phone has voice input. */
function SearchBar({ hints, cream, isInFront }: { hints?: string[]; cream: Animated.AnimatedInterpolation<number>; isInFront: boolean }) {
  const { open } = useGrocery()
  const listen = async () => {
    const heard = await voice?.listen('Say a product, like milk or rice').catch(() => undefined)
    if (heard?.[0]) open({ name: 'search', query: heard[0] })
  }
  const always = 'Search for atta, dal, coke and more'
  return (
    <View style={styles.search}>
      <Press accessibilityLabel="Search for products" accessibilityRole="search" onPress={() => open({ name: 'search' })} style={styles.searchPress}>
        <Icon size={20} source={icons.find} tint={g.text} />
        <View style={box.fill}>
          {hints ? (
            <>
              <Animated.View style={{ opacity: cream.interpolate({ inputRange: [0, 0.4], outputRange: [1, 0] }) }}>
                <Typed isOn={isInFront} words={hints} />
              </Animated.View>
              <Animated.View style={[styles.always, { opacity: cream.interpolate({ inputRange: [0.6, 1], outputRange: [0, 1] }) }]}>
                <Label style={styles.hint}>{always}</Label>
              </Animated.View>
            </>
          ) : (
            <Label style={styles.hint}>{always}</Label>
          )}
        </View>
      </Press>
      {voice && (
        <>
          <View style={styles.searchLine} />
          <Press accessibilityLabel="Search by voice" hitSlop={8} onPress={() => void listen()} style={styles.mic}>
            <Icon size={18} source={icons.mic} tint={g.text} />
          </Press>
        </>
      )}
    </View>
  )
}

/** Search "milk", then the next word: it types itself. Where motion is reduced the first word stands still. */
function Typed({ words, isOn }: { words: string[]; isOn: boolean }) {
  const still = useStill()
  const [shown, setShown] = useState({ at: 0, letters: 1, words })
  // The words of another tab start from the first one.
  if (shown.words !== words) setShown({ at: 0, letters: 1, words })
  const word = words[shown.at % words.length]!
  const isWhole = still || shown.letters >= word.length
  useEffect(() => {
    if (!isOn || still) return
    const timer = setTimeout(
      () => setShown((now) => (isWhole ? { ...now, at: now.at + 1, letters: 1 } : { ...now, letters: now.letters + 1 })),
      isWhole ? 1900 : 70
    )
    return () => clearTimeout(timer)
  }, [isOn, isWhole, shown, still])
  return (
    <Label style={styles.hint}>
      {`Search "${isWhole ? `${word}"` : word.slice(0, shown.letters)}`}
    </Label>
  )
}

/** The row of tabs, only icons: a screen reader says the names. The open one comes to the middle. */
function Tabs({ tabs, tab, onTab }: { tabs: TopTab[]; tab: TopTab; onTab: (tab: TopTab) => void }) {
  const strip = useRef<ComponentRef<typeof ScrollView>>(null)
  const places = useRef(new Map<string, { x: number; width: number }>())
  const { width } = useWindowDimensions()
  useEffect(() => {
    const at = places.current.get(tab.key)
    if (at) strip.current?.scrollTo({ animated: true, x: Math.max(0, at.x - (width - at.width) / 2) })
  }, [tab.key, width])
  return (
    <ScrollView
      accessibilityRole="tablist"
      contentContainerStyle={styles.tabs}
      horizontal
      keyboardShouldPersistTaps="handled"
      ref={strip}
      showsHorizontalScrollIndicator={false}
      style={styles.strip}
    >
      {tabs.map((one) => {
        const isOn = one.key === tab.key
        return (
          <Press
            accessibilityLabel={one.label}
            accessibilityRole="tab"
            accessibilityState={{ selected: isOn }}
            key={one.key}
            onLayout={({ nativeEvent: { layout } }) => void places.current.set(one.key, layout)}
            onPress={() => onTab(one)}
            style={styles.tab}
          >
            <Icon size={29} source={one.icon} tint="#000000" />
            {isOn && <Underline />}
          </Press>
        )
      })}
    </ScrollView>
  )
}

/** Grows from the middle when its tab opens. */
function Underline() {
  const wide = useAnimatedValue(0.2)
  useEffect(() => {
    Animated.spring(wide, { friction: 8, tension: 120, toValue: 1, useNativeDriver: true }).start()
  }, [wide])
  return <Animated.View style={[styles.underline, { transform: [{ scaleX: wide }] }]} />
}

const fetchLive = async () => (await api('/grocery/orders?limit=5', z.array(groceryOrderSchema))).find((order) => isLive(order.status))

/** The order that is on its way, one tap from its page. */
function LiveOrder() {
  const { cart, open, tabSpace } = useGrocery()
  const { data: order } = useLoad(fetchLive, 20_000, 'grocery:live')
  if (!order) return null
  return (
    <LiveBar body={describeOrder(order)} lift={tabSpace - 8} onPress={() => open({ name: 'order', id: order.id })} raised={cart !== null} title={order.store.name} />
  )
}

const styles = StyleSheet.create({
  screen: { backgroundColor: g.white, flex: 1, overflow: 'hidden' },

  top: { left: 0, position: 'absolute', right: 0, top: 0 },
  layer: { inset: 0, overflow: 'hidden', position: 'absolute' },
  picture: { aspectRatio: 1080 / 760, height: undefined, left: 0, position: 'absolute', top: 0, width: '100%' },
  cream: { backgroundColor: mint.soft, inset: 0, position: 'absolute' },
  edge: { bottom: -5, height: 5, left: 0, position: 'absolute', right: 0, ...wash('linear-gradient(180deg, #0000001F 0%, #00000000 100%)') },

  lines: { paddingHorizontal: 12 },
  lead: { alignItems: 'center', alignSelf: 'flex-start', flexDirection: 'row', gap: 3, height: 28, marginLeft: -4, marginTop: 3, maxWidth: '100%' },
  title: { color: g.text, fontSize: 22, fontWeight: '800', letterSpacing: 0.2, lineHeight: 28 },
  address: { alignItems: 'center', flexDirection: 'row', gap: 4, height: 20, maxWidth: '100%' },
  addressText: { color: g.text, flexShrink: 1, fontSize: 13, fontWeight: '600', letterSpacing: 0.1, lineHeight: 18 },

  search: {
    alignItems: 'center',
    backgroundColor: g.white,
    borderColor: '#E8E8EC',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    height: SEARCH,
    marginHorizontal: 12,
  },
  searchPress: { alignItems: 'center', alignSelf: 'stretch', flex: 1, flexDirection: 'row', gap: 10, paddingLeft: 11 },
  hint: { color: g.text, fontSize: 15, letterSpacing: 0.35, lineHeight: 20 },
  always: { left: 0, position: 'absolute', right: 0 },
  searchLine: { backgroundColor: '#E3E3E8', height: 18, width: 1 },
  mic: { alignItems: 'center', height: 44, justifyContent: 'center', width: 48 },

  strip: { borderBottomColor: '#0B3B342E', borderBottomWidth: 1, flexGrow: 0, height: TABS },
  tabs: { gap: 14, paddingHorizontal: 10 },
  tab: { alignItems: 'center', height: TABS - 1, justifyContent: 'center', width: 50 },
  underline: { backgroundColor: g.green, borderTopLeftRadius: 3, borderTopRightRadius: 3, bottom: 0, height: 3, left: 6, position: 'absolute', right: 6 },
})

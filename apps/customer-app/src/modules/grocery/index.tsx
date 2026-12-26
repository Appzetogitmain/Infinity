/* eslint-disable @typescript-eslint/no-require-imports -- React Native loads images with require() */
import { useEffect, useState } from 'react'
import { Animated, StyleSheet, View, useAnimatedValue, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Stack } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { Icon, Label, Letters } from '../../ui'
import { AislePage, Categories } from './Aisle'
import { ProductSheet } from './Cards'
import { CartPage } from './Cart'
import { Flights } from './Flight'
import { Home } from './Home'
import { OrderPage, Orders, Placed } from './Orders'
import { Press, g, letters } from './parts'
import { Saved } from './Saved'
import { Search } from './Search'
import { Sellers } from './Sellers'
import { Shelf } from './Shelf'
import { readShop } from './shelves'
import { ShopProvider } from './shop'
import { BAR_SPACE, GroceryProvider, useActions, useGrocery, useGroceryLoading, useShownItem } from './store'
import type { Bar, Props, Route } from './store'
import { mint } from './tabs'

/** Gets Grocery ready while the home page is open, so it opens at once: its code loads on first use, and the shop is read from the phone. */
export function warmGrocery() {
  void [GroceryProvider, ShopProvider, Home, ProductSheet]
  void readShop()
}

/** Grocery & Daily Needs (M03) for customers. Opens from the Grocery card on the home page. */
export function GroceryModule(props: Props) {
  return (
    <GroceryProvider {...props}>
      <Letters value={letters}>
        <Page>
          <Ready />
        </Page>
      </Letters>
    </GroceryProvider>
  )
}

const Ready = () =>
  useGroceryLoading() ? (
    <View style={[styles.page, { backgroundColor: mint.soft }]} />
  ) : (
    <Shop />
  )

const Shop = () => (
  <ShopProvider isOn={!useGrocery().covered}>
    <Pages />
  </ShopProvider>
)

function Pages() {
  const { pages, back, bar, goTo, onClose } = useGrocery()
  const show = (page: Route, isInFront: boolean) => {
    switch (page.name) {
      case 'store':
        return <Shelf categoryId={page.categoryId} id={page.id} offers={page.offers} />
      case 'aisle':
        return <AislePage id={page.id} />
      case 'search':
        return <Search query={page.query} />
      case 'cart':
        return <CartPage />
      case 'orders':
        return <Orders />
      case 'order':
        return <OrderPage id={page.id} />
      case 'placed':
        return <Placed id={page.id} />
      case 'sellers':
        return <Sellers />
      case 'saved':
        return <Saved isInFront={isInFront} />
    }
  }
  return (
    <>
      <Stack back={back} first={(isInFront) => <Bars isInFront={isInFront} />} onClose={() => (bar === 'home' ? onClose() : goTo('home'))} pages={pages} show={show} />
      <Flights />
      <Shown />
    </>
  )
}

/** The product that was tapped, over all pages. */
function Shown() {
  const item = useShownItem()
  const { showItem } = useActions()
  return item && <ProductSheet item={item} onClose={() => showItem(undefined)} />
}

/** The two pages of the bar at the bottom. One that was opened stays as it was left, out of sight. */
function Bars({ isInFront }: { isInFront: boolean }) {
  const { bar } = useGrocery()
  const [opened, setOpened] = useState<Bar[]>([bar])
  if (!opened.includes(bar)) setOpened([...opened, bar])
  return (
    <View style={styles.page}>
      {opened.map((name) => {
        const isOn = name === bar
        const PageOf = pageOf[name]
        return (
          <View aria-hidden={!isOn} key={name} style={[styles.layer, !isOn && styles.away]}>
            <PageOf isInFront={isInFront && isOn} />
          </View>
        )
      })}
      <Nav />
    </View>
  )
}
const pageOf = { categories: Categories, home: Home }

const bars: { name: Bar; label: string; icon: number; iconOn: number }[] = [
  { icon: require('./images/nav-home.png'), iconOn: require('./images/nav-home-on.png'), label: 'Home', name: 'home' },
  { icon: require('./images/nav-grid.png'), iconOn: require('./images/nav-grid-on.png'), label: 'Categories', name: 'categories' },
]

/** The bar at the bottom, from edge to edge and down to the end of the screen. The mark above glides to the open page. */
function Nav() {
  const { bar, goTo } = useGrocery()
  const { bottom } = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const at = bars.findIndex(({ name }) => name === bar)
  const glide = useAnimatedValue(at)
  useEffect(() => {
    Animated.spring(glide, { friction: 9, tension: 90, toValue: at, useNativeDriver: true }).start()
  }, [at, glide])
  const step = width / bars.length
  const translateX = glide.interpolate({ inputRange: [0, 1], outputRange: [(step - MARK) / 2, step + (step - MARK) / 2] })
  return (
    <View accessibilityRole="tablist" style={[styles.nav, { height: BAR_SPACE + bottom, paddingBottom: bottom }]}>
      <Animated.View style={[styles.mark, { transform: [{ translateX }] }]} />
      {bars.map(({ name, label, icon, iconOn }) => {
        const isOn = name === bar
        return (
          <Press accessibilityLabel={label} accessibilityRole="tab" accessibilityState={{ selected: isOn }} key={name} onPress={() => goTo(name)} style={styles.item}>
            <Icon size={25} source={isOn ? iconOn : icon} tint={isOn ? g.green : g.sub} />
            <Label style={[styles.label, isOn && styles.labelOn]}>{label}</Label>
          </Press>
        )
      })}
    </View>
  )
}
const MARK = 56

const styles = StyleSheet.create({
  page: { backgroundColor: g.white, flex: 1, overflow: 'hidden' },
  layer: { inset: 0, position: 'absolute' },
  away: { transform: [{ translateX: 9999 }] },

  nav: { backgroundColor: g.white, bottom: 0, boxShadow: '0px -1px 8px #0000001A', flexDirection: 'row', left: 0, position: 'absolute', right: 0 },
  mark: { backgroundColor: g.green, borderBottomLeftRadius: 3, borderBottomRightRadius: 3, height: 3, left: 0, position: 'absolute', top: 0, width: MARK },
  item: { alignItems: 'center', flex: 1, gap: 2, justifyContent: 'center' },
  label: { color: g.sub, fontSize: 11.5, fontWeight: '600', letterSpacing: 0.15, lineHeight: 15 },
  labelOn: { color: g.green, fontWeight: '700' },
})

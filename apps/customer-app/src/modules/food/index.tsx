import { useEffect } from 'react'
import type { ComponentProps } from 'react'
import { Animated, StyleSheet, View } from 'react-native'
import { RevealScreen, rise } from '../../RevealScreen'
import { Stack } from '../../kit/pages'
import { BookingPage } from './Booking'
import { Browse } from './Browse'
import { CartPage } from './Cart'
import { Dining } from './Dining'
import { DiningSearch } from './DiningSearch'
import { DishList } from './DishList'
import { OrderLists, OrderPage } from './Orders'
import { Placed } from './Placed'
import { Restaurant } from './Restaurant'
import { Saved } from './Saved'
import { Search } from './Search'
import { Page } from '../../kit/parts'
import type { Tab } from '../../kit/look'
import { TablePage } from './TablePage'
import { Under150 } from './Under150'
import { Loading, Look, TabBar, appLook, box, icons } from './parts'
import { FoodProvider, useFood, useFoodLoading } from './store'
import type { Route } from './store'

type Props = Omit<ComponentProps<typeof FoodProvider>, 'children'>

/** Food & Dining (M02) for customers. Opens from the Food card on the home page. */
export function FoodModule(props: Props) {
  return (
    <FoodProvider {...props}>
      <Page>
        <Ready />
      </Page>
    </FoodProvider>
  )
}

type OrdersPlace = {
  /** The point the page opens from. */
  from: { x: number; y: number }
  /** Given by the History tab, whose bar stays below the lists: tells it when an order is open, which covers the bar. */
  onDeep?: (isDeep: boolean) => void
}

/** "Orders & bookings" of the History tab and the profile: the same lists in the theme of the app, without the rest of Food. */
export function FoodOrdersPage({ from, onDeep, ...props }: Props & OrdersPlace) {
  return (
    <FoodProvider {...props}>
      <View style={StyleSheet.absoluteFill}>
        <OrdersReady from={from} onDeep={onDeep} />
      </View>
    </FoodProvider>
  )
}

const Ready = () => (useFoodLoading() ? <Loading /> : <Pages />)
/** Nothing shows for the moment the cart is read, so the page still grows out of the tap. */
const OrdersReady = (place: Pick<OrdersPlace, 'from'> & { onDeep: OrdersPlace['onDeep'] | undefined }) => (useFoodLoading() ? null : <Pages orders={place} />)

const tabs: Tab[] = [
  { icon: icons.house, key: 'home', label: 'Home' },
  { icon: icons.coupon, key: 'under150', label: 'Under ₹150' },
  { icon: icons.utensils, key: 'dining', label: 'Dining' },
]

function Pages({ orders }: { orders?: ComponentProps<typeof OrdersReady> }) {
  const { pages, back, onClose, home, reset, tab } = useFood()
  const onDeep = orders?.onDeep
  const isDeep = pages.length > 0
  useEffect(() => {
    onDeep?.(isDeep)
    return () => onDeep?.(false)
  }, [isDeep, onDeep])
  const go = (key: string) => {
    if (key === 'home') home()
    else if (key === 'dining' || key === 'under150') reset({ name: key })
  }
  const show = (page: Route, isInFront: boolean) => {
    switch (page.name) {
      case 'restaurant':
        return <Restaurant id={page.id} isInFront={isInFront} />
      case 'table':
        return <TablePage id={page.id} isInFront={isInFront} />
      case 'cart':
        return <CartPage />
      case 'dining':
        return <Dining isInFront={isInFront} />
      case 'diningSearch':
        return <DiningSearch isInFront={isInFront} />
      case 'under150':
        return <Under150 isInFront={isInFront} />
      case 'search':
        return <Search isInFront={isInFront} veg={page.veg} words={page.words} />
      case 'saved':
        return <Saved isInFront={isInFront} />
      case 'order':
        return <OrderPage id={page.id} />
      case 'booking':
        return <BookingPage id={page.id} />
      case 'placed':
        return <Placed id={page.id} />
      case 'dishes':
        return <DishList isInFront={isInFront} kind={page.id} />
    }
  }
  // Every page stands on the white of the module, not on the purple page of the app.
  return (
    <>
      <Stack
        back={back}
        first={(isInFront) =>
          orders ? (
            <RevealScreen from={orders.from} modal={!onDeep} onClose={onClose} title="Orders & bookings">
              {(during) => (
                <Animated.View style={[styles.fill, rise(during, 0.45)]}>
                  <Look value={appLook()}>
                    <OrderLists />
                  </Look>
                </Animated.View>
              )}
            </RevealScreen>
          ) : (
            <Browse isInFront={isInFront} />
          )
        }
        onClose={onClose}
        pages={pages}
        show={(page, isInFront) => <View style={box.page}>{show(page, isInFront)}</View>}
      />
      {tab !== '' && !orders && <TabBar active={tab} isFull onPress={go} tabs={tabs} />}
    </>
  )
}

const styles = StyleSheet.create({ fill: { flex: 1 } })

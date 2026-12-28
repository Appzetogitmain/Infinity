import { View } from 'react-native'
import type { User } from '../../auth'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack } from '../../kit/pages'
import { BookingPage } from './Booking'
import { Browse } from './Browse'
import { CartPage } from './Cart'
import { Dining } from './Dining'
import { DishList } from './DishList'
import { OrderPage, Orders } from './Orders'
import { Placed } from './Placed'
import { Restaurant } from './Restaurant'
import { Saved } from './Saved'
import { Page } from '../../kit/parts'
import type { Tab } from '../../kit/look'
import { TablePage } from './TablePage'
import { Under150 } from './Under150'
import { Loading, TabBar, box, icons } from './parts'
import { FoodProvider, useFood, useFoodLoading } from './store'
import type { Route } from './store'

/** Food & Dining (M02) for customers. Opens from the Food card on the home page. */
export function FoodModule({ user, onClose }: { user: User; onClose: () => void }) {
  return (
    <FoodProvider onClose={onClose} user={user}>
      <Page>
        <Ready />
      </Page>
    </FoodProvider>
  )
}

/** "Orders & bookings" of the profile: the same lists, without the rest of Food around them. */
export function FoodOrdersPage({ user, onClose }: { user: User; onClose: () => void }) {
  return (
    <FoodProvider onClose={onClose} user={user}>
      <Page>
        <Ready isOrders />
      </Page>
    </FoodProvider>
  )
}

const Ready = ({ isOrders = false }: { isOrders?: boolean }) => (useFoodLoading() ? <Loading /> : <Pages isOrders={isOrders} />)

const tabs: Tab[] = [
  { icon: icons.house, key: 'home', label: 'Home' },
  { icon: icons.coupon, key: 'under150', label: 'Under ₹150' },
  { icon: icons.utensils, key: 'dining', label: 'Dining' },
  { icon: icons.receipt, key: 'orders', label: 'Orders' },
]

function Pages({ isOrders }: { isOrders: boolean }) {
  const { pages, back, open, book, onClose, home, reset, tab } = useFood()
  const go = (key: string) => {
    if (key === 'home') home()
    else if (key === 'orders' || key === 'dining' || key === 'under150') reset({ name: key })
  }
  const show = (page: Route, isInFront: boolean) => {
    switch (page.name) {
      case 'restaurant':
        return <Restaurant id={page.id} isInFront={isInFront} />
      case 'table':
        return <TablePage id={page.id} isInFront={isInFront} />
      case 'cart':
        return <CartPage />
      case 'addresses':
        return <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} />
      case 'new-address':
        return <NewAddress back={back} book={book} />
      case 'orders':
        return <Orders onBack={back} onOrder={home} />
      case 'dining':
        return <Dining isInFront={isInFront} />
      case 'under150':
        return <Under150 isInFront={isInFront} />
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
        first={(isInFront) => (isOrders ? <View style={box.page}><Orders onBack={onClose} title="Orders & bookings" /></View> : <Browse isInFront={isInFront} />)}
        onClose={onClose}
        pages={pages}
        show={(page, isInFront) => <View style={box.page}>{show(page, isInFront)}</View>}
      />
      {tab !== '' && !isOrders && <TabBar active={tab} isFull onPress={go} tabs={tabs} />}
    </>
  )
}

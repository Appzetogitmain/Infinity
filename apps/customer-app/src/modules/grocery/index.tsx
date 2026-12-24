import { View } from 'react-native'
import type { User } from '../../auth'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack } from '../../kit/pages'
import { Page } from '../../kit/parts'
import { Browse } from './Browse'
import { CartPage } from './Cart'
import { OrderPage, Orders, Placed } from './Orders'
import { Saved } from './Saved'
import { Categories, Sellers } from './Sellers'
import { Shelf } from './Shelf'
import type { Tab } from '../../kit/look'
import { TabBar, box, icons } from './parts'
import { GroceryProvider, useGrocery, useGroceryLoading } from './store'
import type { Route } from './store'

/** Grocery & Daily Needs (M03) for customers. Opens from the Grocery card on the home page. */
export function GroceryModule({ user, onClose, onProfile }: { user: User; onClose: () => void; onProfile: () => void }) {
  return (
    <GroceryProvider onClose={onClose} onProfile={onProfile} user={user}>
      <Page>
        <Ready />
      </Page>
    </GroceryProvider>
  )
}

const Ready = () => (useGroceryLoading() ? <View style={box.page} /> : <Pages />)

const tabs: Tab[] = [
  { icon: icons.house, key: 'home', label: 'Home' },
  { icon: icons.grid, key: 'categories', label: 'Category' },
  { icon: icons.receipt, key: 'orders', label: 'Orders' },
  { icon: icons.heart, key: 'saved', label: 'Wishlist' },
  { icon: icons.person, key: 'profile', label: 'Profile' },
]

function Pages() {
  const { pages, back, open, book, onClose, home, reset, onProfile, tab } = useGrocery()
  const go = (key: string) => {
    if (key === 'home') home()
    else if (key === 'profile') onProfile()
    else if (key === 'categories' || key === 'orders' || key === 'saved') reset({ name: key })
  }
  const show = (page: Route, isInFront: boolean) => {
    switch (page.name) {
      case 'store':
        return <Shelf categoryId={page.categoryId} id={page.id} isInFront={isInFront} offers={page.offers} />
      case 'cart':
        return <CartPage />
      case 'addresses':
        return <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} />
      case 'new-address':
        return <NewAddress back={back} book={book} />
      case 'orders':
        return <Orders />
      case 'order':
        return <OrderPage id={page.id} />
      case 'placed':
        return <Placed id={page.id} />
      case 'sellers':
        return <Sellers isInFront={isInFront} />
      case 'categories':
        return <Categories isInFront={isInFront} />
      case 'saved':
        return <Saved isInFront={isInFront} />
    }
  }
  return (
    <>
      <Stack back={back} first={(isInFront) => <Browse isInFront={isInFront} />} onClose={onClose} pages={pages} show={show} />
      {tab !== '' && <TabBar active={tab} onPress={go} tabs={tabs} />}
    </>
  )
}

import { View } from 'react-native'
import type { User } from '../../auth'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack } from '../../kit/pages'
import { Browse } from './Browse'
import { CartPage } from './Cart'
import { DishList } from './DishList'
import { OrderPage, Orders } from './Orders'
import { Placed } from './Placed'
import { Restaurant } from './Restaurant'
import { Saved } from './Saved'
import { Page } from '../../kit/parts'
import type { Tab } from '../../kit/look'
import { Loading, TabBar, box, icons } from './parts'
import { FoodProvider, useFood, useFoodLoading } from './store'
import type { Route } from './store'

/** Food & Dining (M02) for customers. Opens from the Food card on the home page. */
export function FoodModule({ user, onClose, onProfile }: { user: User; onClose: () => void; onProfile: () => void }) {
  return (
    <FoodProvider onClose={onClose} onProfile={onProfile} user={user}>
      <Page>
        <Ready />
      </Page>
    </FoodProvider>
  )
}

const Ready = () => (useFoodLoading() ? <Loading /> : <Pages />)

const tabs: Tab[] = [
  { icon: icons.house, key: 'home', label: 'Home' },
  { icon: icons.receipt, key: 'orders', label: 'Orders' },
  { icon: icons.heart, key: 'saved', label: 'Wishlist' },
  { icon: icons.person, key: 'profile', label: 'Profile' },
]

function Pages() {
  const { pages, back, open, book, onClose, home, reset, onProfile, tab } = useFood()
  const go = (key: string) => {
    if (key === 'home') home()
    else if (key === 'profile') onProfile()
    else if (key === 'orders' || key === 'saved') reset({ name: key })
  }
  const show = (page: Route, isInFront: boolean) => {
    switch (page.name) {
      case 'restaurant':
        return <Restaurant id={page.id} isInFront={isInFront} />
      case 'cart':
        return <CartPage />
      case 'addresses':
        return <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} />
      case 'new-address':
        return <NewAddress back={back} book={book} />
      case 'orders':
        return <Orders />
      case 'saved':
        return <Saved isInFront={isInFront} />
      case 'order':
        return <OrderPage id={page.id} />
      case 'placed':
        return <Placed id={page.id} />
      case 'dishes':
        return <DishList isInFront={isInFront} kind={page.id} />
    }
  }
  // Every page stands on the grey of the module, not on the purple page of the app.
  return (
    <>
      <Stack
        back={back}
        first={(isInFront) => <Browse isInFront={isInFront} />}
        onClose={onClose}
        pages={pages}
        show={(page, isInFront) => <View style={box.page}>{show(page, isInFront)}</View>}
      />
      {tab !== '' && <TabBar active={tab} onPress={go} tabs={tabs} />}
    </>
  )
}

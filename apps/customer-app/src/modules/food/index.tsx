import type { User } from '../../auth'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack } from '../../kit/pages'
import { Browse } from './Browse'
import { CartPage } from './Cart'
import { DishList } from './DishList'
import { OrderPage, Orders } from './Orders'
import { Placed } from './Placed'
import { Restaurant } from './Restaurant'
import { Loading, Page } from './parts'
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

const Ready = () => (useFoodLoading() ? <Loading /> : <Pages />)

function Pages() {
  const { pages, back, open, book, onClose } = useFood()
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
      case 'order':
        return <OrderPage id={page.id} />
      case 'placed':
        return <Placed id={page.id} />
      case 'dishes':
        return <DishList isInFront={isInFront} kind={page.id} />
    }
  }
  return <Stack back={back} first={(isInFront) => <Browse isInFront={isInFront} />} onClose={onClose} pages={pages} show={show} />
}

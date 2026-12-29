import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack } from '../../kit/pages'
import { AccountPage } from './Account'
import { CartPage } from './Cart'
import { Home } from './Home'
import { MeasurementsPage } from './Measurements'
import { NavBar, useBarHeight } from './NavBar'
import { OrderPage } from './Order'
import { OrdersPage } from './Orders'
import { PlanPage, PlansPage } from './Plans'
import { QuickPage } from './Quick'
import { ClaimsPage } from './Report'
import { ShopPage } from './Shop'
import { ServicesPage, ShopsPage } from './Shops'
import { box, Loading, Page } from './look'
import { LaundryProvider, useLaundry } from './store'
import type { Props, Route } from './store'

/** Laundry & Lifestyle (M12) for customers. Opens from the Laundry card on the home page. */
export function LaundryModule(props: Props) {
  return (
    <LaundryProvider {...props}>
      <Page>
        <Pages />
      </Page>
    </LaundryProvider>
  )
}

function Pages() {
  const { back, book, onClose, open, pages } = useLaundry()
  const { bottom } = useSafeAreaInsets()
  const bar = useBarHeight()
  const show = (page: Route, isInFront: boolean) => {
    switch (page.name) {
      case 'shop':
        return <ShopPage id={page.id} service={page.service} />
      case 'shops':
        return <ShopsPage key={`${page.service ?? ''}-${page.only ?? ''}`} only={page.only} service={page.service} title={page.title} />
      case 'services':
        return <ServicesPage />
      case 'quick':
        return <QuickPage />
      case 'account':
        return <AccountPage />
      case 'cart':
        return <CartPage />
      case 'orders':
        return <OrdersPage isInFront={isInFront} />
      case 'order':
        return <OrderPage id={page.id} isInFront={isInFront} />
      case 'plans':
        return <PlansPage />
      case 'plan':
        return <PlanPage id={page.id} />
      case 'claims':
        return <ClaimsPage />
      case 'measurements':
        return <MeasurementsPage />
      case 'addresses':
        return book ? <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} /> : <Loading />
      case 'new-address':
        return book ? <NewAddress back={back} book={book} /> : <Loading />
    }
  }
  return (
    <>
      <View style={[box.fill, { paddingBottom: bar && bar + bottom }]}>
        <Stack back={back} first={(isInFront) => <Home isInFront={isInFront} />} onClose={onClose} pages={pages} show={(page, isInFront) => <View style={box.page}>{show(page, isInFront)}</View>} />
      </View>
      <NavBar />
    </>
  )
}

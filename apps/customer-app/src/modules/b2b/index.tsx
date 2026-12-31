import { View } from 'react-native'
import type { User } from '../../auth'
import { Addresses, NewAddress } from '../../kit/Addresses'
import { Stack } from '../../kit/pages'
import { BusinessPage, ProfilePage } from './Business'
import { CartPage, CheckoutPage } from './Cart'
import { CategoriesPage, Home } from './Home'
import { InvoicePage, OrderPage, OrdersPage } from './Orders'
import { ProductPage, ProductsPage } from './Products'
import { NewRfqPage, RfqPage, RfqsPage } from './Rfqs'
import { SupplierPage, SuppliersPage } from './Suppliers'
import { Page, TabBar, box, icons } from './parts'
import { B2bProvider, tabRoutes, useB2b } from './store'
import type { Route } from './store'

/** B2B Procurement (M10) for buyers. Opens from the B2B card on the home page. */
export function B2bModule({ user, onClose }: { user: User; onClose: () => void }) {
  return (
    <B2bProvider onClose={onClose} user={user}>
      <Page>
        <Pages />
      </Page>
    </B2bProvider>
  )
}

const tabs = [
  { icon: icons.home, key: 'home', label: 'Home' },
  { icon: icons.grid, key: 'categories', label: 'Categories' },
  { icon: icons.document, key: 'rfqs', label: 'Quotes' },
  { icon: icons.receipt, key: 'orders', label: 'Orders' },
  { icon: icons.person, key: 'account', label: 'Profile' },
]

function Pages() {
  const state = useB2b()
  const { pages, back, onClose, home, reset } = state
  const top = pages.at(-1)?.name ?? 'home'
  const isTab = top === 'home' || (pages.length === 1 && (tabRoutes as readonly string[]).includes(top))
  return (
    <View style={box.page}>
      <View style={box.fill}>
        <Stack back={back} first={(isInFront) => <Home isInFront={isInFront} />} isStill onClose={onClose} pages={pages} show={(page, isInFront) => <View style={box.page}>{show(page, isInFront, state)}</View>} />
      </View>
      {isTab && (
        <TabBar
          active={top}
          isFull
          onPress={(key) => {
            const name = tabRoutes.find((one) => one === key)
            if (name) reset({ name })
            else home()
          }}
          tabs={tabs}
        />
      )}
    </View>
  )
}

function show(page: Route, isInFront: boolean, { back, book, open }: ReturnType<typeof useB2b>) {
  switch (page.name) {
    case 'categories':
      return <CategoriesPage />
    case 'products':
      return <ProductsPage {...page} />
    case 'product':
      return <ProductPage id={page.id} />
    case 'suppliers':
      return <SuppliersPage />
    case 'supplier':
      return <SupplierPage id={page.id} />
    case 'cart':
      return <CartPage />
    case 'checkout':
      return <CheckoutPage supplierId={page.id} />
    case 'orders':
      return <OrdersPage isInFront={isInFront} />
    case 'order':
      return <OrderPage id={page.id} isInFront={isInFront} />
    case 'invoice':
      return <InvoicePage id={page.id} />
    case 'rfqs':
      return <RfqsPage isInFront={isInFront} />
    case 'rfq':
      return <RfqPage id={page.id} isInFront={isInFront} />
    case 'new-rfq':
      return <NewRfqPage product={page.product} supplierId={page.supplierId} />
    case 'account':
      return <ProfilePage />
    case 'addresses':
      return book && <Addresses back={back} book={book} onNew={() => open({ name: 'new-address' })} />
    case 'new-address':
      return book && <NewAddress back={back} book={book} />
    case 'business':
      return <BusinessPage />
  }
}

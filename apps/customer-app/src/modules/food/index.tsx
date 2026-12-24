import { useEffect } from 'react'
import { BackHandler, StyleSheet, View } from 'react-native'
import type { User } from '../../auth'
import { Addresses, NewAddress } from './Addresses'
import { Browse } from './Browse'
import { CartPage } from './Cart'
import { OrderPage, Orders } from './Orders'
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

/** The first page with the opened ones on top. Pages below stay as they were left. */
function Pages() {
  const { pages, back, onClose } = useFood()
  const depth = pages.length

  useEffect(() => {
    const button = BackHandler.addEventListener('hardwareBackPress', () => {
      if (depth) back()
      else onClose()
      return true
    })
    return () => button.remove()
  }, [depth, back, onClose])

  return (
    <>
      <View aria-hidden={depth > 0} style={styles.fill}>
        <Browse isInFront={depth === 0} />
      </View>
      {pages.map((page, i) => (
        <Page key={`${i}-${page.name}-${'id' in page ? page.id : ''}`}>
          <View aria-hidden={i < depth - 1} style={styles.fill}>
            {show(page, i === depth - 1)}
          </View>
        </Page>
      ))}
    </>
  )
}

function show(page: Route, isInFront: boolean) {
  switch (page.name) {
    case 'restaurant':
      return <Restaurant id={page.id} isInFront={isInFront} />
    case 'cart':
      return <CartPage />
    case 'addresses':
      return <Addresses />
    case 'new-address':
      return <NewAddress />
    case 'orders':
      return <Orders />
    case 'order':
      return <OrderPage id={page.id} />
  }
}

const styles = StyleSheet.create({ fill: { flex: 1 } })

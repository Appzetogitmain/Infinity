import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Alert, Keyboard } from 'react-native'
import type { User } from '../../auth'
import { useAddressBook } from '../../kit/addressBook'
import { newId } from '../../kit/format'
import { usePages } from '../../kit/pages'
import { readSaved, storage } from '../../storage'
import { addLine } from './model'
import type { Cart, CartLine } from './model'

type Saved = { cart: Cart | null }

export type Route =
  | { name: 'restaurant'; id: string }
  | { name: 'cart' | 'addresses' | 'new-address' | 'orders' }
  | { name: 'order' | 'placed'; id: string }
  | { name: 'dishes'; id: 'popular' | 'budget' }

const KEY = 'food'

/** The cart, kept on this phone, the addresses and the open pages. */
function useFoodState(user: User, onClose: () => void) {
  const [saved, setSaved] = useState<Saved>()
  const pages = usePages<Route>()
  const book = useAddressBook()

  useEffect(() => {
    void readSaved<Saved>(KEY)
      .catch(() => undefined)
      .then((found) => setSaved(found ?? { cart: null }))
  }, [])

  const update = useCallback((change: (now: Saved) => Saved) => {
    setSaved((now) => now && change(now))
  }, [])
  useEffect(() => {
    if (saved) void storage.setItem(KEY, JSON.stringify(saved)).catch(() => {})
  }, [saved])

  const actions = useMemo(() => {
    const setCart = (cart: Cart | null) => update((now) => ({ ...now, cart }))
    return {
      setCart,
      setLines: (change: (lines: CartLine[]) => CartLine[]) =>
        update((now) => {
          const lines = now.cart ? change(now.cart.lines) : []
          return { ...now, cart: now.cart && lines.length ? { ...now.cart, lines } : null }
        }),
    }
  }, [update])

  if (!saved || !book) return undefined
  const { cart } = saved
  return {
    ...actions,
    ...pages,
    book,
    address: book.address,
    cart,
    onClose: () => {
      Keyboard.dismiss()
      onClose()
    },
    user,
    /** Adds to the cart. One cart holds one restaurant, so another one asks before replacing it. */
    add(shop: { id: string; name: string }, lines: CartLine[], onAdded = () => {}) {
      const fresh = { orderKey: newId(), restaurantId: shop.id, restaurantName: shop.name, lines }
      if (!cart || cart.restaurantId === shop.id) {
        actions.setCart(cart ? { ...cart, lines: lines.reduce(addLine, cart.lines) } : fresh)
        return onAdded()
      }
      Alert.alert(
        'Start a new cart?',
        `Your cart has dishes from ${cart.restaurantName}. They will be removed.`,
        [
          { style: 'cancel', text: 'Keep cart' },
          {
            onPress: () => {
              actions.setCart(fresh)
              onAdded()
            },
            text: 'Start new',
          },
        ]
      )
    },
  }
}

const FoodContext = createContext<ReturnType<typeof useFoodState>>(undefined)

export function FoodProvider({
  user,
  onClose,
  children,
}: {
  user: User
  onClose: () => void
  children: ReactNode
}) {
  return <FoodContext value={useFoodState(user, onClose)}>{children}</FoodContext>
}

/** Undefined until the saved cart is read. */
export const useFoodLoading = () => useContext(FoodContext) === undefined

export function useFood() {
  const food = useContext(FoodContext)
  if (!food) throw new Error('useFood is used outside the loaded food module.')
  return food
}

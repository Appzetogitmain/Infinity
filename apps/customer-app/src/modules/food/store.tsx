import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Alert, Keyboard } from 'react-native'
import type { Address } from '@shared/contracts/food'
import type { User } from '../../auth'
import { readSaved, storage } from '../../storage'
import { addLine } from './model'
import type { Cart, CartLine } from './model'

export type SavedAddress = Address & { id: string }
type Saved = { cart: Cart | null; addresses: SavedAddress[]; addressId: string | null }

export type Route =
  | { name: 'restaurant'; id: string }
  | { name: 'cart' | 'addresses' | 'new-address' | 'orders' }
  | { name: 'order'; id: string }

const KEY = 'food'
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`

/** Cart and addresses, kept on this phone, and the open pages. */
function useFoodState(user: User, onClose: () => void) {
  const [saved, setSaved] = useState<Saved>()
  const [pages, setPages] = useState<Route[]>([])

  useEffect(() => {
    void readSaved<Saved>(KEY)
      .catch(() => undefined)
      .then((found) => setSaved(found ?? { addressId: null, addresses: [], cart: null }))
  }, [])

  const update = useCallback((change: (now: Saved) => Saved) => {
    setSaved((now) => now && change(now))
  }, [])
  useEffect(() => {
    if (saved) void storage.setItem(KEY, JSON.stringify(saved)).catch(() => {})
  }, [saved])

  const actions = useMemo(() => {
    const setCart = (cart: Cart | null) => update((now) => ({ ...now, cart }))
    // Closes the keyboard too: Android would give it to a field of the page that shows next.
    const show = (change: (now: Route[]) => Route[]) => {
      Keyboard.dismiss()
      setPages(change)
    }
    return {
      open: (page: Route) => show((now) => [...now, page]),
      back: () => show((now) => now.slice(0, -1)),
      /** Shows this page with only the first food page behind it. */
      reset: (page: Route) => show(() => [page]),
      setCart,
      setLines: (change: (lines: CartLine[]) => CartLine[]) =>
        update((now) => {
          const lines = now.cart ? change(now.cart.lines) : []
          return { ...now, cart: now.cart && lines.length ? { ...now.cart, lines } : null }
        }),
      saveAddress: (address: Address) => {
        const id = newId()
        update((now) => ({ ...now, addressId: id, addresses: [{ ...address, id }, ...now.addresses] }))
      },
      selectAddress: (addressId: string) => update((now) => ({ ...now, addressId })),
      removeAddress: (id: string) =>
        update((now) => {
          const addresses = now.addresses.filter((address) => address.id !== id)
          return {
            ...now,
            addresses,
            addressId: now.addressId === id ? (addresses[0]?.id ?? null) : now.addressId,
          }
        }),
    }
  }, [update])

  if (!saved) return undefined
  const { cart, addresses, addressId } = saved
  return {
    ...actions,
    addresses,
    address: addresses.find(({ id }) => id === addressId),
    cart,
    onClose: () => {
      Keyboard.dismiss()
      onClose()
    },
    pages,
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

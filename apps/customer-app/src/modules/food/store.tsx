import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Alert, Keyboard } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { favoriteSchema, favoritesSchema } from '@shared/contracts/food'
import type { Favorite } from '@shared/contracts/food'
import { api } from '../../api'
import type { User } from '../../auth'
import { useAddressBook } from '../../kit/addressBook'
import { newId } from '../../kit/format'
import { TAB_SPACE } from '../../kit/look'
import { usePages } from '../../kit/pages'
import { messageOf } from '../../kit/useLoad'
import { readSaved, storage } from '../../storage'
import { addLine } from './model'
import type { Cart, CartLine } from './model'

type Saved = { cart: Cart | null }

export type Route =
  | { name: 'restaurant' | 'table'; id: string }
  | { name: 'cart' | 'orders' | 'saved' | 'dining' | 'under150' }
  | { name: 'order' | 'placed' | 'booking'; id: string }
  /** `words` are looked for at once. `veg` is the veg mode of the first page. */
  | { name: 'search'; id?: undefined; veg: boolean; words: string }
  | { name: 'dishes'; id: 'popular' | 'deals' | 'budget' | 'store99' }

type Props = {
  user: User
  onClose: () => void
  /** Opens "Select a location" of the app from this point. The place picked there is the address here too. */
  onLocation: (from: { x: number; y: number }) => void
}

const KEY = 'food'
/** The pages that stand beside the first page in the bar at the bottom. */
const tabPages: Route['name'][] = ['under150', 'dining', 'orders']
const heartKey = (kind: Favorite['kind'], id: string) => `${kind}:${id}`

/** The cart, kept on this phone, the address, the hearts and the open pages. */
function useFoodState({ user, onClose, onLocation }: Props) {
  const [saved, setSaved] = useState<Saved>()
  const pages = usePages<Route>()
  const book = useAddressBook(user.place)
  const [hearts, setHearts] = useState<ReadonlySet<string>>(new Set())
  // What was tapped on this phone, so the list from the server never undoes a heart tapped while it loaded.
  const tapped = useRef(new Map<string, boolean>())

  // Without the list the hearts only start empty, so a failure here is not shown.
  useEffect(() => {
    void api('/food/favorites', favoritesSchema)
      .then(({ ids }) => {
        const next = new Set(ids.map(({ kind, id }) => heartKey(kind, id)))
        for (const [key, on] of tapped.current) {
          if (on) next.add(key)
          else next.delete(key)
        }
        setHearts(next)
      })
      .catch(() => {})
  }, [])

  const setHeart = useCallback((key: string, on: boolean) => {
    tapped.current.set(key, on)
    setHearts((now) => {
      const next = new Set(now)
      if (on) next.add(key)
      else next.delete(key)
      return next
    })
  }, [])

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
  const top = pages.pages.at(-1)
  // The bar at the bottom shows on the first page and on the pages opened from it.
  const tab = top === undefined ? 'home' : pages.pages.length === 1 && tabPages.includes(top.name) ? top.name : ''
  return {
    ...actions,
    ...pages,
    /** The open page of the bar at the bottom, or '' when the bar is hidden. */
    tab,
    /** The room the bar takes at the bottom of the screen. 0 when it is hidden. */
    tabSpace: tab ? TAB_SPACE : 0,
    /** The place on the home page, as in Grocery. Undefined without a pincode: nothing can be delivered there. */
    address: book.here,
    cart,
    onClose: () => {
      Keyboard.dismiss()
      onClose()
    },
    pickLocation: (event?: GestureResponderEvent) => {
      Keyboard.dismiss()
      onLocation({ x: event?.nativeEvent.pageX ?? 0, y: event?.nativeEvent.pageY ?? 0 })
    },
    user,
    isSaved: (kind: Favorite['kind'], id: string) => hearts.has(heartKey(kind, id)),
    /** Saves or removes a restaurant or a dish. The heart changes at once and goes back when the server refuses. */
    toggleSaved(kind: Favorite['kind'], id: string) {
      const key = heartKey(kind, id)
      const on = !hearts.has(key)
      setHeart(key, on)
      const sent = on
        ? api('/food/favorites', favoriteSchema, { body: { id, kind }, method: 'PUT' })
        : api(`/food/favorites/${kind}/${id}`, favoriteSchema, { method: 'DELETE' })
      void sent.catch((error: unknown) => {
        setHeart(key, !on)
        Alert.alert(on ? 'Could not save this' : 'Could not remove this', messageOf(error))
      })
    },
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

export function FoodProvider({ children, ...props }: Props & { children: ReactNode }) {
  return <FoodContext value={useFoodState(props)}>{children}</FoodContext>
}

/** Undefined until the saved cart is read. */
export const useFoodLoading = () => useContext(FoodContext) === undefined

export function useFood() {
  const food = useContext(FoodContext)
  if (!food) throw new Error('useFood is used outside the loaded food module.')
  return food
}

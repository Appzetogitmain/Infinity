import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Alert } from 'react-native'
import { favoriteSchema, favoritesSchema } from '@shared/contracts/grocery'
import type { Favorite } from '@shared/contracts/grocery'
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
  | { name: 'store'; id: string; /** Opens on this category. */ categoryId?: string; /** Opens on the offers only. */ offers?: boolean }
  | { name: 'cart' | 'addresses' | 'new-address' | 'orders' | 'sellers' | 'categories' | 'saved' }
  | { name: 'order' | 'placed'; id: string }

const KEY = 'grocery'
/** The pages that stand beside the first page in the bar at the bottom. */
const tabPages: Route['name'][] = ['categories', 'orders', 'saved']
const heartKey = (kind: Favorite['kind'], id: string) => `${kind}:${id}`

/** The cart, kept on this phone, the addresses, the hearts and the open pages. */
function useGroceryState(user: User, onClose: () => void, onProfile: () => void) {
  const [saved, setSaved] = useState<Saved>()
  const pages = usePages<Route>()
  const book = useAddressBook(user.place)
  const [hearts, setHearts] = useState<ReadonlySet<string>>(new Set())
  // What was tapped on this phone, so the list from the server never undoes a heart tapped while it loaded.
  const tapped = useRef(new Map<string, boolean>())

  // Without the list the hearts only start empty, so a failure here is not shown.
  useEffect(() => {
    void api('/grocery/favorites', favoritesSchema)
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
  useEffect(() => {
    if (saved) void storage.setItem(KEY, JSON.stringify(saved)).catch(() => {})
  }, [saved])

  const setCart = useCallback((cart: Cart | null) => setSaved({ cart }), [])
  const setLines = useCallback(
    (change: (lines: CartLine[]) => CartLine[]) =>
      setSaved((now) => {
        if (!now?.cart) return now
        const lines = change(now.cart.lines)
        return { cart: lines.length ? { ...now.cart, lines } : null }
      }),
    []
  )

  if (!saved || !book) return undefined
  const { cart } = saved
  const top = pages.pages.at(-1)
  // The bar at the bottom shows on the first page and on the pages opened from it.
  const tab = top === undefined ? 'home' : pages.pages.length === 1 && tabPages.includes(top.name) ? top.name : ''
  return {
    ...pages,
    onProfile,
    /** The open page of the bar at the bottom, or '' when the bar is hidden. */
    tab,
    /** The room the bar takes at the bottom of the screen. 0 when it is hidden. */
    tabSpace: tab ? TAB_SPACE : 0,
    book,
    address: book.address,
    cart,
    onClose,
    setCart,
    setLines,
    user,
    isSaved: (kind: Favorite['kind'], id: string) => hearts.has(heartKey(kind, id)),
    /** Saves or removes a store or a product. The heart changes at once and goes back when the server refuses. */
    toggleSaved(kind: Favorite['kind'], id: string) {
      const key = heartKey(kind, id)
      const on = !hearts.has(key)
      setHeart(key, on)
      const sent = on
        ? api('/grocery/favorites', favoriteSchema, { body: { id, kind }, method: 'PUT' })
        : api(`/grocery/favorites/${kind}/${id}`, favoriteSchema, { method: 'DELETE' })
      void sent.catch((error: unknown) => {
        setHeart(key, !on)
        Alert.alert(on ? 'Could not save this' : 'Could not remove this', messageOf(error))
      })
    },
    /** Adds to the cart. One cart holds one store, so another one asks before replacing it. */
    add(store: { id: string; name: string }, lines: CartLine[], onAdded = () => {}) {
      const fresh = { orderKey: newId(), storeId: store.id, storeName: store.name, lines }
      if (!cart || cart.storeId === store.id) {
        setCart(cart ? { ...cart, lines: lines.reduce(addLine, cart.lines) } : fresh)
        return onAdded()
      }
      Alert.alert('Start a new cart?', `Your cart has products from ${cart.storeName}. They will be removed.`, [
        { style: 'cancel', text: 'Keep cart' },
        {
          onPress: () => {
            setCart(fresh)
            onAdded()
          },
          text: 'Start new',
        },
      ])
    },
  }
}

const GroceryContext = createContext<ReturnType<typeof useGroceryState>>(undefined)

export function GroceryProvider({
  user,
  onClose,
  onProfile,
  children,
}: {
  user: User
  onClose: () => void
  onProfile: () => void
  children: ReactNode
}) {
  return <GroceryContext value={useGroceryState(user, onClose, onProfile)}>{children}</GroceryContext>
}

/** Undefined until the saved cart is read. */
export const useGroceryLoading = () => useContext(GroceryContext) === undefined

export function useGrocery() {
  const grocery = useContext(GroceryContext)
  if (!grocery) throw new Error('useGrocery is used outside the loaded grocery module.')
  return grocery
}

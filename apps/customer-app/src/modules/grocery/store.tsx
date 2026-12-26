import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Alert } from 'react-native'
import type { GestureResponderEvent } from 'react-native'
import { favoriteSchema, favoritesSchema } from '@shared/contracts/grocery'
import type { Favorite } from '@shared/contracts/grocery'
import { api } from '../../api'
import type { User } from '../../auth'
import { useAddressBook } from '../../kit/addressBook'
import { newId } from '../../kit/format'
import { usePages } from '../../kit/pages'
import { messageOf } from '../../kit/useLoad'
import { readSaved, storage } from '../../storage'
import { addLine } from './model'
import type { Cart, CartLine, Item } from './model'
import { readShop } from './shelves'

/** A category the customer opened, and how many products it had. The first page goes on with it. */
type Seen = { id: string; count: number }
type Saved = {
  cart: Cart | null
  /** The newest first. */
  seen?: Seen[]
  /** The words searched for, the newest first. */
  searched?: string[]
}
export type Route =
  | { name: 'store'; id: string; /** Opens on this category. */ categoryId?: string; /** Opens on the offers only. */ offers?: boolean }
  | { name: 'aisle'; id: string }
  | { name: 'search'; query?: string }
  | { name: 'cart' | 'orders' | 'sellers' | 'saved' }
  | { name: 'order' | 'placed'; id: string }

/** The pages of the bar at the bottom. */
export type Bar = 'home' | 'categories'
/** The room the bar takes above the bottom edge. */
export const BAR_SPACE = 60

export type Props = {
  user: User
  onClose: () => void
  /** Opens "Select location" of the home page from where the finger is. The place picked there is the address here too. */
  onLocation: (event: GestureResponderEvent) => void
  /** Another page of the app lies over the module. */
  covered: boolean
}

const KEY = 'grocery'
const heartKey = (kind: Favorite['kind'], id: string) => `${kind}:${id}`

/** The cart and what was looked at, kept on this phone, the addresses, the hearts and the open pages. */
function useGroceryState({ user, onClose, onLocation, covered }: Props) {
  const [saved, setSaved] = useState<Saved>()
  const pages = usePages<Route>()
  const [bar, setBar] = useState<Bar>('home')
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
    void Promise.all([readSaved<Saved>(KEY).catch(() => undefined), readShop()]).then(([found]) => setSaved(found ?? { cart: null }))
  }, [])
  useEffect(() => {
    if (saved) void storage.setItem(KEY, JSON.stringify(saved)).catch(() => {})
  }, [saved])

  const setCart = useCallback((cart: Cart | null) => setSaved((now) => ({ ...now, cart })), [])
  const setLines = useCallback(
    (change: (lines: CartLine[]) => CartLine[]) =>
      setSaved((now) => {
        if (!now?.cart) return now
        const lines = change(now.cart.lines)
        return { ...now, cart: lines.length ? { ...now.cart, lines } : null }
      }),
    []
  )
  const history = useMemo(() => {
    const first = <T,>(item: T, list: T[] = [], isSame: (other: T) => boolean) => [item, ...list.filter((other) => !isSame(other))].slice(0, 8)
    return {
      sawAisle: (seen: Seen) => setSaved((now) => now && { ...now, seen: first(seen, now.seen, ({ id }) => id === seen.id) }),
      forgetAisle: (id: string) => setSaved((now) => now && { ...now, seen: now.seen?.filter((seen) => seen.id !== id) }),
      searchedFor: (words: string) =>
        setSaved((now) => now && { ...now, searched: first(words, now.searched, (other) => other.toLowerCase() === words.toLowerCase()) }),
      forgetSearches: () => setSaved((now) => now && { ...now, searched: [] }),
    }
  }, [])

  if (!saved || !book) return undefined
  const { cart, seen = [], searched = [] } = saved
  return {
    ...pages,
    ...history,
    seen,
    searched,
    bar,
    covered,
    /** Opens a page of the bar at the bottom. */
    goTo: setBar,
    /** The room the bar takes at the bottom of the screen. 0 when a page lies over it. */
    tabSpace: pages.pages.length ? 0 : BAR_SPACE,
    /** The place on the home page, and no other, so both always say the same. Undefined without a pincode: nothing can be delivered there. */
    address: book.here,
    cart,
    onClose,
    onLocation,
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
        // Two quick taps both count: the second one adds to what the first one left.
        setSaved((now) => ({ ...now, cart: now?.cart?.storeId === store.id ? { ...now.cart, lines: lines.reduce(addLine, now.cart.lines) } : fresh }))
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

/** What a card needs. It never changes, so the cards are not drawn again with every change of the cart. */
type Actions = { open: (page: Route) => void; showItem: (item: Item | undefined) => void }
const ActionsContext = createContext<Actions | undefined>(undefined)
const ItemContext = createContext<Item | undefined>(undefined)

export function GroceryProvider({ children, ...props }: Props & { children: ReactNode }) {
  const grocery = useGroceryState(props)
  const [item, showItem] = useState<Item>()
  const open = grocery?.open
  const actions = useMemo(() => open && { open, showItem }, [open])
  return (
    <GroceryContext value={grocery}>
      <ActionsContext value={actions}>
        <ItemContext value={item}>{children}</ItemContext>
      </ActionsContext>
    </GroceryContext>
  )
}

/** Undefined until the saved cart is read. */
export const useGroceryLoading = () => useContext(GroceryContext) === undefined
/** The product whose sheet is open. */
export const useShownItem = () => useContext(ItemContext)

export function useGrocery() {
  const grocery = useContext(GroceryContext)
  if (!grocery) throw new Error('useGrocery is used outside the loaded grocery module.')
  return grocery
}

export function useActions() {
  const actions = useContext(ActionsContext)
  if (!actions) throw new Error('useActions is used outside the loaded grocery module.')
  return actions
}

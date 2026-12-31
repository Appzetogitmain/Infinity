import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { b2bConfigSchema, b2bMyBuyerSchema } from '@shared/contracts/b2b'
import type { B2bProduct } from '@shared/contracts/b2b'
import { api } from '../../api'
import type { User } from '../../auth'
import { useAddressBook } from '../../kit/addressBook'
import { usePages } from '../../kit/pages'
import { useLoad } from '../../kit/useLoad'
import { readSaved, storage } from '../../storage'
import { withLine } from './model'
import type { CartLine } from './model'

export type Route =
  | { name: 'categories' | 'rfqs' | 'orders' | 'account' | 'cart' | 'business' | 'addresses' | 'new-address' }
  | { name: 'products'; title: string; category?: string; q?: string; sort?: 'newest'; deals?: true }
  | { name: 'product' | 'supplier' | 'order' | 'invoice' | 'rfq'; id: string }
  | { name: 'suppliers' }
  | { name: 'checkout'; id: string }
  | { name: 'new-rfq'; product?: B2bProduct; supplierId?: string }

/** The pages with the bar at the bottom. */
export const tabRoutes = ['categories', 'rfqs', 'orders', 'account'] as const

const fetchBuyer = () => api('/b2b/buyer', b2bMyBuyerSchema)
const fetchConfig = () => api('/b2b/config', b2bConfigSchema)

function useB2bState(user: User, onClose: () => void) {
  const pages = usePages<Route>()
  const book = useAddressBook(user.place)
  const { data: buyer, error: buyerError, reload: reloadBuyer } = useLoad(fetchBuyer)
  const { data: config } = useLoad(fetchConfig)
  const [cart, setCart] = useState<CartLine[]>()
  // One phone can have several people, so each has a cart of their own.
  const key = `b2b-cart-${user.phone}`

  useEffect(() => {
    void readSaved<CartLine[]>(key).catch(() => undefined).then((saved) => setCart(saved ?? []))
  }, [key])
  useEffect(() => {
    if (cart) void storage.setItem(key, JSON.stringify(cart)).catch(() => {})
  }, [cart, key])

  const setLine = useCallback((product: B2bProduct, quantity: number) => setCart((now) => withLine(now ?? [], product, quantity)), [])
  const clearSupplier = useCallback((id: string) => setCart((now) => now?.filter(({ product }) => product.supplier.id !== id)), [])

  return useMemo(
    () => ({ ...pages, book, buyer, buyerError, cart: cart ?? [], clearSupplier, config, onClose, reloadBuyer, setLine, user }),
    [pages, book, buyer, buyerError, cart, clearSupplier, config, onClose, reloadBuyer, setLine, user]
  )
}

const B2bContext = createContext<ReturnType<typeof useB2bState> | undefined>(undefined)
export function B2bProvider({ user, onClose, children }: { user: User; onClose: () => void; children: ReactNode }) {
  return <B2bContext value={useB2bState(user, onClose)}>{children}</B2bContext>
}
export function useB2b() {
  const state = useContext(B2bContext)
  if (!state) throw new Error('useB2b is used outside the B2B module.')
  return state
}

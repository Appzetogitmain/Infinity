import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { GestureResponderEvent } from 'react-native'
import { ApiRequestError } from '@shared/contracts/http'
import type { RateDto, ServiceId } from '@shared/contracts/laundry'
import type { User } from '../../auth'
import { useAddressBook } from '../../kit/addressBook'
import { usePages } from '../../kit/pages'
import { messageOf } from '../../kit/useLoad'
import { readSaved, storage } from '../../storage'
import {  } from './look'
import { changeLine } from './model'
import type { Cart, Line } from './model'

export type Route =
  | { name: 'shop'; id: string; service?: ServiceId }
  | { name: 'shops'; service?: ServiceId; only?: string; title: string }
  | { name: 'cart' | 'orders' | 'plans' | 'measurements' | 'services' | 'claims' | 'quick' | 'account' }
  | { name: 'order' | 'plan'; id: string }
  | { name: 'addresses' | 'new-address' }

/** The reason of a wrong field says more than "correct the fields". */
export const reasonOf = (error: unknown) =>
  (error instanceof ApiRequestError ? Object.values(error.fieldErrors ?? {})[0] : undefined) ?? messageOf(error)

/** Runs something the customer asked for, once at a time, and keeps the reason when it fails. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      return true
    } catch (e) {
      setError(reasonOf(e))
      return false
    } finally {
      setBusy(false)
    }
  }, [])
  return { busy, error, run, setError }
}

export type Props = { user: User; onClose: () => void; onNotifications: (event: GestureResponderEvent) => void }
const KEY = 'laundry-carts'
type Shop = { id: string; name: string }

/** The open pages, the addresses and the carts. A cart is kept on this phone, one for each shop. */
function useLaundryState({ onClose, onNotifications, user }: Props) {
  const pages = usePages<Route>()
  const book = useAddressBook(user.place)
  const [carts, setCarts] = useState<Cart[]>()
  useEffect(() => {
    void readSaved<Cart[]>(KEY).catch(() => undefined).then((saved) => setCarts((now) => now ?? saved ?? []))
  }, [])
  useEffect(() => {
    if (carts) void storage.setItem(KEY, JSON.stringify(carts)).catch(() => {})
  }, [carts])

  const actions = useMemo(() => {
    /** The cart that was changed last is the first one, and the one that opens. */
    const put = (cart: Cart, others: Cart[]) => (cart.lines.length ? [cart, ...others] : others).slice(0, 5)
    return {
      step: (shop: Shop, kind: Cart['kind'], rate: RateDto, by: 1 | -1) =>
        setCarts((now = []) => {
          const mine = now.find(({ shopId }) => shopId === shop.id)
          // Work at home and things that are collected cannot be one order.
          const lines = mine?.kind === kind ? mine.lines : []
          return put({ isFirm: mine?.isFirm ?? true, kind, lines: changeLine(lines, rate, by), shopId: shop.id, shopName: shop.name }, now.filter((cart) => cart !== mine))
        }),
      setLine: (shop: Shop, kind: Cart['kind'], line: Line) =>
        setCarts((now = []) => {
          const mine = now.find(({ shopId }) => shopId === shop.id)
          const lines = (mine?.kind === kind ? mine.lines : []).filter(({ rate }) => rate.id !== line.rate.id)
          return put({ isFirm: mine?.isFirm ?? true, kind, lines: line.quantity > 0 ? [...lines, line] : lines, shopId: shop.id, shopName: shop.name }, now.filter((cart) => cart !== mine))
        }),
      /** This cart is the open one now. The others stay. */
      pickCart: (cart: Cart) => setCarts((now = []) => put(cart, now.filter(({ shopId }) => shopId !== cart.shopId))),
      dropCart: (shopId: string) => setCarts((now = []) => now.filter((cart) => cart.shopId !== shopId)),
    }
  }, [])
  return useMemo(() => ({ ...pages, ...actions, book, carts: carts ?? [], cart: carts?.[0], onClose, onNotifications, user }), [pages, actions, book, carts, onClose, onNotifications, user])
}

const LaundryContext = createContext<ReturnType<typeof useLaundryState> | undefined>(undefined)
export function LaundryProvider({ children, ...props }: Props & { children: ReactNode }) {
  return <LaundryContext value={useLaundryState(props)}>{children}</LaundryContext>
}
export function useLaundry() {
  const laundry = useContext(LaundryContext)
  if (!laundry) throw new Error('useLaundry is used outside the Laundry module.')
  return laundry
}

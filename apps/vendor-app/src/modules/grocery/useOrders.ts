import { useCallback, useMemo } from 'react'
import { groceryOrderSchema } from '@shared/contracts/grocery'
import type { GroceryOrderDto } from '@shared/contracts/grocery'
import type { StoreStatus } from '@shared/contracts/grocery/partner'
import { z } from 'zod'
import { api } from '../../api'
import { messageOf } from '../../useLoad'
import { useLive, usePatches } from './live'
import { nextAfter } from './model'

const listSchema = z.array(groceryOrderSchema)
/** New orders have to show up fast. */
export const REFRESH = 5000

export type Move = (order: GroceryOrderDto, change: StoreStatus) => Promise<string>
export type Resend = (order: GroceryOrderDto) => Promise<void>

/**
 * The orders of one store. The live ones are loaded every 5 seconds, whichever page is open, so that a new order
 * is never missed. The finished ones are loaded only while `withPast` is on.
 */
export function useOrders(storeId: string, withPast: boolean) {
  const base = `/grocery/partner/stores/${storeId}/orders`
  const loadLive = useCallback(() => api(`${base}?group=live&limit=100`, listSchema), [base])
  const loadPast = useCallback(() => api(`${base}?group=past&limit=50`, listSchema), [base])
  const live = useLive(loadLive, REFRESH)
  const past = useLive(loadPast, REFRESH, !withPast)
  const { patches, put, drop, apply } = usePatches<GroceryOrderDto>()
  const reloadLive = live.reload
  const reloadPast = past.reload

  const orders = useMemo(() => {
    const loaded = [...(live.data ?? []), ...(past.data ?? [])]
    // An order that was just finished can be in both lists for a moment.
    const once = loaded.filter((order, i) => loaded.findIndex(({ id }) => id === order.id) === i)
    return apply(once).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }, [live.data, past.data, apply])

  const reload = useCallback(async () => {
    await Promise.all([reloadLive(), withPast ? reloadPast() : undefined])
  }, [reloadLive, reloadPast, withPast])

  /**
   * Changes an order. The new status shows at once and is taken back when the server refuses.
   * "Delivered" waits for the server, because only it knows the customer's code. Answers with the error, or ''.
   */
  const move = useCallback<Move>(
    async (order, change) => {
      if (change.to !== 'delivered') put({ ...order, status: change.to, next: nextAfter(change.to, Boolean(order.driver)) })
      try {
        put(await api(`${base}/${order.id}/status`, groceryOrderSchema, { body: change, method: 'POST' }))
        await reload()
        return ''
      } catch (e) {
        void reload()
        return messageOf(e)
      } finally {
        // Also the rollback: without the patch the order shows as the server has it.
        drop(order.id)
      }
    },
    [base, put, drop, reload]
  )

  /** Asks the delivery partners again. Throws with the server's reason when it refuses. */
  const resend = useCallback<Resend>(
    async (order) => {
      try {
        put(await api(`${base}/${order.id}/resend`, groceryOrderSchema, { method: 'POST' }))
      } finally {
        // Also after a refusal: a delivery partner may have taken the order in the meantime.
        await reload()
        drop(order.id)
      }
    },
    [base, put, drop, reload]
  )

  return { orders, patches, error: live.error ?? (withPast ? past.error : undefined), isLoading: !live.data, isLoadingPast: withPast && !past.data, reload, move, resend }
}

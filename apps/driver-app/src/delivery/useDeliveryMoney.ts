import { useCallback } from 'react'
import { sumUp } from '../format'
import { useLoad } from '../useLoad'
import { fromEach, loadOrders } from './api'
import { cashTaken, endedAt } from './model'

/** What the latest 100 deliveries of each business brought, and the cash taken for them. */
export function useDeliveryMoney(finished: string) {
  const load = useCallback(async () => {
    void finished // a new delivery needs a new sum
    const { rows: orders } = await fromEach((business) => loadOrders(business, 'status=delivered'))
    return {
      cash: sumUp(orders.map((order) => ({ at: endedAt(order), paise: cashTaken(order) }))),
      pay: sumUp(orders.map((order) => ({ at: endedAt(order), paise: order.payPaise }))),
    }
  }, [finished])
  return useLoad(load, 5 * 60_000)
}
export type DeliveryMoney = ReturnType<typeof useDeliveryMoney>

import { changeOrderStatus, createOrder, getOrder } from '@/core/orders/orders.service'
import { templateFlow as flow } from './template.flow'

const module = '_template'

/**
 * Business rules live here. When a module has its own tables, add
 * `<name>.repository.ts` for its database queries and call it from this file.
 */
export const create = (input: { customerId: string; totalPaise: number; idempotencyKey: string }) =>
  createOrder({ module, flow, ...input })

export const get = (id: string) => getOrder(module, id)

export const changeStatus = (input: { id: string; to: string; reason?: string }) =>
  changeOrderStatus({ module, flow, ...input })

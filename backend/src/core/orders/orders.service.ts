import { randomUUID } from 'node:crypto'
import type { OrderDto } from '@contracts/orders'
import { db } from '../../config/database'
import type { Order } from '../../generated/prisma/client'
import { ApiError } from '../../utils/ApiError'
import { assertTransition, type OrderFlow } from './order-flow'

export const toOrderDto = (order: Order): OrderDto => ({
  id: order.id,
  module: order.module,
  status: order.status,
  customerId: order.customerId,
  totalPaise: Number(order.totalPaise),
  createdAt: order.createdAt.toISOString(),
})

type CreateOrder = {
  module: string
  flow: OrderFlow
  customerId: string
  totalPaise: number
  /** Repeating a request with the same key returns the first order, not a second one. */
  idempotencyKey: string
}

export async function createOrder({ module, flow, customerId, totalPaise, idempotencyKey }: CreateOrder) {
  const id = randomUUID()
  // skipDuplicates makes simultaneous repeats safe: only one insert wins.
  const order = await db.$transaction(async (tx) => {
    const { count } = await tx.order.createMany({
      data: [{ id, module, status: flow.initial, customerId, totalPaise, idempotencyKey }],
      skipDuplicates: true,
    })
    if (count === 1) await tx.orderEvent.create({ data: { orderId: id, toStatus: flow.initial, actorId: customerId } })
    return tx.order.findUniqueOrThrow({
      where: { customerId_idempotencyKey: { customerId, idempotencyKey } },
    })
  })
  if (order.module !== module || order.totalPaise !== BigInt(totalPaise)) {
    throw ApiError.conflict('This request key was already used for a different order.', 'IDEMPOTENCY_MISMATCH')
  }
  return order
}

export async function getOrder(module: string, id: string) {
  const order = await db.order.findFirst({ where: { id, module } })
  if (!order) throw ApiError.notFound('Order')
  return order
}

type ChangeStatus = { module: string; flow: OrderFlow; id: string; to: string; actorId?: string; reason?: string }

/** The only way to change an order status. Checks the flow and records the change. */
export async function changeOrderStatus({ module, flow, id, to, actorId, reason }: ChangeStatus) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id, module } })
    if (!order) throw ApiError.notFound('Order')
    assertTransition(flow, order.status, to)

    // The version check stops two people from changing the same order at once.
    const { count } = await tx.order.updateMany({
      where: { id, version: order.version },
      data: { status: to, version: { increment: 1 } },
    })
    if (count === 0) throw ApiError.conflict('This order was just updated. Please refresh.', 'ORDER_CHANGED')

    await tx.orderEvent.create({ data: { orderId: id, fromStatus: order.status, toStatus: to, actorId, reason } })
    return tx.order.findUniqueOrThrow({ where: { id } })
  })
}

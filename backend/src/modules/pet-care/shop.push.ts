import type { Address } from '@contracts/addresses'
import { db } from '@/config/database'
import { pushClosed, pushRequest } from '@/core/notifications/push'

/** An order was paid: the seller packs it. The card only opens it. It is packed in the app, after looking at the size and the date. */
export const tellShopOrder = (orderId: string) =>
  pushRequest(async () => {
    const row = await db.petShopOrder.findUniqueOrThrow({ where: { orderId }, include: { order: true, provider: true, lines: true } })
    if (row.order.status !== 'placed') return null
    const [first] = row.lines
    return {
      to: [row.provider.ownerId],
      request: {
        key: orderId,
        title: 'New shop order',
        amountPaise: Number(row.order.totalPaise),
        line1: `${first!.quantity} × ${first!.name}, ${first!.variant}${row.lines.length > 1 ? `, and ${row.lines.length - 1} more` : ''}`,
        line2: (row.address as Address).city,
        accept: { path: `/pet-care/partner/providers/${row.providerId}/shop/orders/${orderId}/seen` },
      },
    }
  })
export const closeShopOrder = (orderId: string) =>
  pushClosed(orderId, async () => {
    const row = await db.petShopOrder.findUnique({ where: { orderId }, include: { provider: true } })
    return row ? [row.provider.ownerId] : []
  })

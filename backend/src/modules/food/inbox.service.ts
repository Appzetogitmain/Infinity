import type { AccountRole } from '@contracts/accounts'
import { inboxSchema, type ChannelKey, type InboxItemDto, type MessageState } from '@contracts/food/notifications'
import { db } from '@/config/database'
import type { Account, Prisma } from '@/generated/prisma/client'
import { enabledStates, orderWords } from './notifications.rules'
import { audiencesOf, channelList, savedWords } from './notifications.service'

/**
 * What one person reads in the app: messages an admin sent, steps of their orders and answers from support.
 * Orders and support already keep their own history, so those two are read from there and never copied.
 */
const SIZE = 50
const newest = { orderBy: { createdAt: 'desc' }, take: SIZE } as const

/** Not older than the account: a new customer does not start with last year's messages. */
async function announcements(account: Account): Promise<InboxItemDto[]> {
  const rows = await db.foodNotification.findMany({
    where: {
      createdAt: { gte: account.createdAt },
      OR: [{ audience: { in: await audiencesOf(account.role as AccountRole, account.id) } }, { accountIds: { has: account.id } }],
    },
    ...newest,
  })
  return rows.map(({ id, title, message, createdAt }) => ({
    id, kind: 'announcement', title, message, orderId: null, createdAt: createdAt.toISOString(),
  }))
}

type Step = { state: string; number: string; reason: string; isTakeaway: boolean }

async function orderSteps(
  states: string[],
  order: Prisma.OrderWhereInput,
  say: (step: Step) => { title: string; message: string }
): Promise<InboxItemDto[]> {
  const rows = await db.orderEvent.findMany({
    where: { toStatus: { in: states }, order: { ...order, module: 'food' } },
    include: { order: { select: { food: { select: { number: true, isTakeaway: true } } } } },
    ...newest,
  })
  return rows.map((row) => ({
    id: row.id,
    kind: 'order',
    ...say({ state: row.toStatus, number: row.order.food?.number ?? '', reason: row.reason ?? '', isTakeaway: row.order.food?.isTakeaway ?? false }),
    orderId: row.orderId,
    createdAt: row.createdAt.toISOString(),
  }))
}

async function supportReplies(accountId: string): Promise<InboxItemDto[]> {
  const rows = await db.supportMessage.findMany({
    where: { authorKind: 'staff', ticket: { accountId, module: 'food' } },
    include: { ticket: { select: { number: true } } },
    ...newest,
  })
  return rows.map((row) => ({
    id: row.id,
    kind: 'support',
    title: `Support answered ${row.ticket.number}`,
    message: row.body,
    orderId: null,
    createdAt: row.createdAt.toISOString(),
  }))
}

const cancelled = ({ number, reason }: Step) => ({
  title: `Order cancelled (#${number})`,
  message: reason || 'This order was cancelled.',
})

async function ordersFor(account: Account, isOn: (key: ChannelKey) => boolean): Promise<InboxItemDto[]> {
  if (account.role === 'customer') {
    if (!isOn('customer_order_status')) return []
    const saved = await savedWords()
    return orderSteps(enabledStates(saved), { customerId: account.id }, (step) => orderWords(saved, step.state as MessageState, step))
  }
  if (account.role === 'partner') {
    return orderSteps(
      ['created', ...(isOn('restaurant_order_cancelled') ? ['cancelled_by_customer', 'cancelled_by_admin'] : [])],
      { food: { restaurant: { ownerId: account.id } } },
      (step) =>
        step.state === 'created'
          ? { title: `New ${step.isTakeaway ? 'takeaway ' : ''}order (#${step.number})`, message: 'A new order came in. Open it to accept.' }
          : cancelled(step)
    )
  }
  return isOn('driver_order_cancelled')
    ? orderSteps(['cancelled_by_customer', 'cancelled_by_restaurant', 'cancelled_by_admin'], { food: { driverId: account.id } }, cancelled)
    : []
}

const supportChannel: Record<AccountRole, ChannelKey> = {
  customer: 'customer_support', partner: 'restaurant_support', driver: 'driver_support',
}

export async function inbox(account: Account): Promise<InboxItemDto[]> {
  const channels = await channelList()
  const isOn = (key: ChannelKey) => channels.some((one) => one.key === key && one.isOn)
  const parts = await Promise.all([
    announcements(account),
    ordersFor(account, isOn),
    isOn(supportChannel[account.role as AccountRole]) ? supportReplies(account.id) : [],
  ])
  return inboxSchema.parse(parts.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, SIZE))
}

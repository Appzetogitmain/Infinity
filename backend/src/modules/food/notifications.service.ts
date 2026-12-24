import type { AccountRole } from '@contracts/accounts'
import {
  channelsInputSchema, notificationSchema, orderMessagesInputSchema,
  type ChannelsInput, type NotificationAudience, type NotificationDto, type NotificationInput, type OrderMessagesInput,
  type RecipientDto,
} from '@contracts/food/notifications'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { FoodNotification, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { channelsView, orderMessages } from './notifications.rules'
import { readSetting, writeSetting } from './saved-settings'

/**
 * The admin's side of messages in the apps: sending one, the words for each step of an order, and what is switched on.
 * What people read is in inbox.service. Nothing is pushed to a phone.
 */

/* ---------- Messages an admin sends ---------- */

const toDto = (row: FoodNotification): NotificationDto =>
  notificationSchema.parse({ ...row, createdAt: row.createdAt.toISOString() })

export const list = async () =>
  (await db.foodNotification.findMany({ orderBy: { createdAt: 'desc' }, take: 200 })).map(toDto)

/** The accounts each audience is made of. A restaurant is reached through its owner. */
const ownerIds = async (where: Prisma.FoodRestaurantWhereInput = {}) =>
  (
    await db.foodRestaurant.findMany({ where: { ...where, status: 'approved' }, distinct: ['ownerId'], select: { ownerId: true } })
  ).map((row) => row.ownerId)
const customers = { role: 'customer', isActive: true } satisfies Prisma.AccountWhereInput
const drivers = { role: 'driver', isActive: true, driver: { status: 'approved' } } satisfies Prisma.AccountWhereInput

async function countOf(audience: NotificationAudience, accountIds: string[]) {
  const count = (where: Prisma.AccountWhereInput) => db.account.count({ where })
  const restaurants = async () => count({ isActive: true, id: { in: await ownerIds() } })
  if (audience === 'selected') return count({ isActive: true, id: { in: accountIds } })
  if (audience === 'customers') return count(customers)
  if (audience === 'drivers') return count(drivers)
  if (audience === 'restaurants') return restaurants()
  const counts = await Promise.all([count(customers), count(drivers), restaurants()])
  return counts.reduce((sum, one) => sum + one, 0)
}

export async function sendMessage(staffId: string, input: NotificationInput) {
  const accountIds = input.audience === 'selected' ? [...new Set(input.accountIds)] : []
  const recipientCount = await countOf(input.audience, accountIds)
  if (accountIds.length > recipientCount) {
    throw ApiError.validation({ accountIds: 'Someone you chose has no active account. Choose again.' })
  }
  if (!recipientCount) throw ApiError.validation({ audience: 'Nobody would get this message.' })
  const { title, message, audience } = input
  const row = await db.foodNotification.create({
    data: { title, message, audience, accountIds, recipientCount, createdBy: staffId },
  })
  await recordAudit(staffId, 'food.notification.send', 'food_notification', row.id, { title, audience, recipientCount })
  return toDto(row)
}

/** Deleted here, it also leaves the apps. */
export async function removeMessage(id: string, staffId: string) {
  const { count } = await db.foodNotification.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Notification')
  await recordAudit(staffId, 'food.notification.delete', 'food_notification', id)
}

/** People to choose from: at most 50 of each kind, the newest first. */
export async function recipients(search: string): Promise<RecipientDto[]> {
  const has = { contains: search, mode: 'insensitive' } as const
  const named: Prisma.AccountWhereInput = search ? { OR: [{ name: has }, { phone: has }] } : {}
  const newest = { orderBy: { createdAt: 'desc' }, take: 50 } as const
  const [people, riders, shops] = await Promise.all([
    db.account.findMany({ where: { ...customers, ...named }, ...newest }),
    db.account.findMany({ where: { ...drivers, ...named }, ...newest }),
    db.foodRestaurant.findMany({
      where: { status: 'approved', ...(search ? { OR: [{ name: has }, { ownerName: has }, { phone: has }] } : {}) },
      select: { ownerId: true, name: true, phone: true },
      ...newest,
    }),
  ])
  const owners = await db.account.findMany({
    where: { isActive: true, id: { in: shops.map((shop) => shop.ownerId) } },
    select: { id: true },
  })
  const row = (kind: RecipientDto['kind'], accountId: string, name: string, phone: string) => ({ accountId, kind, name, phone })
  return [
    ...people.map((one) => row('customer', one.id, one.name || one.phone, one.phone)),
    // An owner of several restaurants is one person with one inbox.
    ...owners.map(({ id }) => {
      const own = shops.filter((shop) => shop.ownerId === id)
      return row('restaurant', id, own.map((shop) => shop.name).join(', '), own[0]?.phone ?? '')
    }),
    ...riders.map((one) => row('driver', one.id, one.name || one.phone, one.phone)),
  ]
}

/** The audiences an account belongs to. */
export async function audiencesOf(role: AccountRole, accountId: string): Promise<NotificationAudience[]> {
  if (role === 'customer') return ['all', 'customers']
  if (role === 'partner') return (await ownerIds({ ownerId: accountId })).length ? ['all', 'restaurants'] : []
  return (await db.driver.count({ where: { accountId, status: 'approved' } })) ? ['all', 'drivers'] : []
}

/* ---------- What the system says, and what is switched on ---------- */

const WORDS = 'order-messages'
const CHANNELS = 'notification-channels'

export const savedWords = async () => orderMessagesInputSchema.parse(await readSetting(WORDS))
export const words = async () => orderMessages(await savedWords())
export async function saveWords(value: OrderMessagesInput, staffId: string) {
  await writeSetting(WORDS, value, staffId, 'food.order_messages.update')
  return orderMessages(value)
}

export const channelList = async () => channelsView(channelsInputSchema.parse(await readSetting(CHANNELS)))
export async function saveChannels(value: ChannelsInput, staffId: string) {
  await writeSetting(CHANNELS, value, staffId, 'food.notification_channels.update')
  return channelsView(value)
}

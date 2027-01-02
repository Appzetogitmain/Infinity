import type { z } from 'zod'
import type { MessageDto, sendMessageSchema } from '@contracts/mobility'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import type { Prisma, TaxiRide } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'

type Person = { id: string; role: string }

/** A ride of this person, as the customer or as the driver. */
export const isPartOf = (accountId: string): Prisma.TaxiRideWhereInput => ({
  OR: [{ order: { customerId: accountId } }, { driverId: accountId }],
})

/*
 * When each person last opened the chat. Only for the ticks and the number on the chat button,
 * so it is kept in Redis for two days. Without Redis nothing is marked as seen.
 */
const READ_SECONDS = 2 * 24 * 60 * 60
const readKey = (rideId: string, accountId: string) => `taxi:chat-read:${rideId}:${accountId}`
async function readAt(rideId: string, accountId: string | null | undefined) {
  if (!accountId) return new Date(0)
  const saved = await redis.get(readKey(rideId, accountId)).catch(() => null)
  return new Date(saved ? Number(saved) : 0)
}

/** A driver who took over a ride does not read what was written to the driver before. */
const since = (ride: TaxiRide, readerId: string | undefined) =>
  readerId && readerId === ride.driverId && ride.acceptedAt ? ride.acceptedAt : new Date(0)

/** How many messages the reader of each live ride has not opened yet. */
export async function unreadOf(rows: (TaxiRide & { order: { customerId: string } })[], viewer: 'customer' | 'driver') {
  const live = rows.filter((row) => row.liveDriverId)
  const counts = await Promise.all(
    live.map(async (row): Promise<[string, number]> => {
      const reader = viewer === 'customer' ? row.order.customerId : row.driverId!
      const read = await readAt(row.orderId, reader)
      const from = since(row, reader)
      return [row.orderId, await db.taxiMessage.count({ where: { orderId: row.orderId, senderId: { not: reader }, createdAt: { gt: read > from ? read : from } } })]
    })
  )
  return new Map(counts)
}

/** Opening the chat marks it as read. A member of staff (`viewer` null) leaves no mark. */
export async function messagesOf(rideId: string, viewer: Person | null): Promise<MessageDto[]> {
  const ride = await db.taxiRide.findFirst({
    where: { orderId: rideId, ...(viewer ? isPartOf(viewer.id) : {}) }, include: { order: { select: { customerId: true } } },
  })
  if (!ride) throw ApiError.notFound('Ride')
  const rows = await db.taxiMessage.findMany({
    where: { orderId: rideId, createdAt: { gte: since(ride, viewer?.id) } }, orderBy: { createdAt: 'desc' }, take: 200,
  })
  const people = await db.account.findMany({ where: { id: { in: rows.map((row) => row.senderId) } }, select: { id: true, name: true } })
  const nameOf = new Map(people.map(({ id, name }) => [id, name]))

  const { customerId } = ride.order
  const [customerRead, driverRead] = await Promise.all([readAt(rideId, customerId), readAt(rideId, ride.driverId)])
  if (viewer) await redis.set(readKey(rideId, viewer.id), Date.now(), 'EX', READ_SECONDS).catch(() => undefined)
  return rows.reverse().map(({ id, senderId, text, createdAt }) => ({
    id, text, isMine: senderId === viewer?.id, sender: nameOf.get(senderId) ?? '',
    isSeen: (senderId === customerId ? driverRead : customerRead) >= createdAt,
    createdAt: createdAt.toISOString(),
  }))
}

/** Open from the moment a driver accepts until the ride ends. */
export async function sendMessage(sender: Person, rideId: string, { id, text }: z.infer<typeof sendMessageSchema>) {
  const ride = await db.taxiRide.findFirst({
    where: {
      orderId: rideId, ...isPartOf(sender.id), liveDriverId: { not: null },
      order: { status: { in: ['accepted', 'arriving', 'started', 'arrived'] } },
    },
  })
  if (!ride) throw ApiError.conflict('This chat is closed.', 'CHAT_CLOSED')
  // The same message sent again after a lost answer is already here.
  await db.taxiMessage.createMany({ data: [{ ...(id ? { id } : {}), orderId: rideId, senderId: sender.id, text }], skipDuplicates: true })
  return messagesOf(rideId, sender)
}

import type { Address } from '@contracts/addresses'
import type { BeautyDeliveryDto, BeautyDeliveryState, ListDeliveries, MoveDelivery } from '@contracts/beauty/delivery'
import { db } from '@/config/database'
import { logger } from '@/config/logger'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { readyDriver } from '@/core/partners-kyc/drivers'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { askRiders, calls, closeRiders, FRESH_LOCATION, OFFER_KM, unfinished } from './riders'
import { checkCode, complete, dueOf, findSale, lock, peopleOf, refuse, saleParts, totalOf, type SavedLine } from './sales.service'
import { deliveryStates, releaseFlow, saleFlow } from './sale.flow'
import { getSettings } from './settings.service'

/** What a delivery partner does with the product orders of salons. The API has the shape of Food and Grocery. */

const module = 'beauty'
const parts = { ...saleParts, order: { include: { events: { orderBy: { createdAt: 'asc' } } } } } as const satisfies Prisma.BeautySaleInclude
type Row = Prisma.BeautySaleGetPayload<{ include: typeof parts }>
const mine = (driverId: string): Prisma.BeautySaleWhereInput => ({ driverId })

const names: Record<string, BeautyDeliveryState> = { ready: 'ready_for_pickup', completed: 'delivered' }
const nameOf = (status: string) => names[status] ?? (status as BeautyDeliveryState)

/** Someone who does not hold the order does not need the customer's number. */
async function toDtos(rows: Row[], isTheirs: boolean): Promise<BeautyDeliveryDto[]> {
  const people = await peopleOf(rows.map(({ order }) => order.customerId))
  return rows.map((row) => {
    const { order, salon } = row
    const customer = people.get(order.customerId)
    const readyAt = order.events.filter(({ toStatus }) => toStatus === 'ready').at(-1)?.createdAt ?? row.createdAt
    return {
      id: row.orderId, number: row.number, status: nameOf(order.status),
      store: {
        name: salon.name, address: [salon.addressLine, salon.area, salon.city].filter(Boolean).join(', '), phone: salon.phone,
        location: { latitude: salon.latitude, longitude: salon.longitude },
      },
      customer: { name: customer?.name ?? '', phone: isTheirs ? (customer?.phone ?? null) : null },
      address: row.address as Address, distanceKm: row.distanceKm,
      lines: (row.lines as SavedLine[]).map(({ name, quantity }) => ({ name, quantity })),
      totalPaise: totalOf(row), cashPaise: dueOf(row) || row.collectedPaise, riderPayPaise: row.riderPayPaise,
      askedAt: calls.askedAt(row.orderId, readyAt)!.toISOString(), createdAt: row.createdAt.toISOString(),
      events: order.events.map(({ toStatus, reason, createdAt }) => ({ status: nameOf(toStatus), reason, at: createdAt.toISOString() })),
    }
  })
}

export async function getDelivery(driverId: string, orderId: string) {
  const row = await db.beautySale.findFirst({ where: { ...mine(driverId), orderId }, include: parts })
  if (!row) throw ApiError.notFound('Order')
  return (await toDtos([row], true))[0]!
}
export async function listDeliveries(driverId: string, { group, status, limit }: ListDeliveries) {
  const where = group === 'live' ? unfinished(driverId) : { ...mine(driverId), ...(status ? { order: { status: 'completed' } } : {}) }
  return toDtos(await db.beautySale.findMany({ where, include: parts, orderBy: { createdAt: 'desc' }, take: limit }), true)
}

/** Packed orders near the delivery partner that nobody has taken, nearest first. None while they have one. */
export async function offers(driverId: string) {
  const { latitude, longitude, locatedAt } = await readyDriver(driverId, 'beauty')
  if (latitude === null || longitude === null || !locatedAt || Date.now() - locatedAt.getTime() > FRESH_LOCATION) {
    throw refuse('Turn on location to see orders near you.', 'LOCATION_NEEDED')
  }
  if (await db.beautySale.count({ where: unfinished(driverId) })) return []
  const rows = await db.beautySale.findMany({
    where: { driverId: null, deliveryOtp: { not: '' }, order: { status: 'ready' } }, include: parts, orderBy: { createdAt: 'asc' }, take: 500,
  })
  const near = rows
    .filter(({ orderId }) => !calls.hasGivenBack(orderId, driverId))
    .map((row) => ({ row, meters: metersBetween(row.salon, { latitude, longitude }) }))
    .filter(({ meters }) => meters <= OFFER_KM * 1000)
    .sort((a, b) => a.meters - b.meters)
    .slice(0, 20)
  return toDtos(near.map(({ row }) => row), false)
}

/** Only one delivery partner gets the order, even when several tap at the same moment. */
export async function accept(driverId: string, orderId: string) {
  await readyDriver(driverId, 'beauty')
  await db.$transaction(async (tx) => {
    // Two accepts by one partner wait for each other, so they cannot end up with two orders.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`beauty_driver|${driverId}`}))`
    if (await tx.beautySale.count({ where: { ...unfinished(driverId), orderId: { not: orderId } } })) {
      throw refuse('Finish the order you have before you take another.', 'HAS_ORDER')
    }
    await tx.$queryRaw`SELECT order_id FROM beauty_sales WHERE order_id = ${orderId}::uuid FOR UPDATE`
    // Read after the lock, so what the salon did in the meantime is seen.
    const { count } = await tx.beautySale.updateMany({
      where: { orderId, driverId: null, deliveryOtp: { not: '' }, order: { status: 'ready' } }, data: { driverId },
    })
    if (!count) throw refuse('This order is no longer available.', 'ORDER_TAKEN')
  })
  void closeRiders(orderId, driverId)
  return getDelivery(driverId, orderId)
}

export async function move(driverId: string, orderId: string, { to, otp }: MoveDelivery) {
  const row = await findSale(mine(driverId), orderId)
  if (to === 'delivered') {
    if (row.order.status !== 'reached_drop') throw refuse('First say that you have reached the customer.')
    await checkCode(row, otp)
    await complete(orderId, (await getSettings()).productBps, 'cash', driverId, driverId)
  } else {
    await changeOrderStatus({
      module, flow: saleFlow, id: orderId, to, actorId: driverId,
      alsoSave: async (tx) => {
        if ((await lock(tx, orderId)).driverId !== driverId) throw refuse('This order is no longer yours.')
      },
    })
  }
  return getDelivery(driverId, orderId)
}

/** Gives the order back before taking it from the salon. The others are asked again. */
export async function release(driverId: string, orderId: string, reason: string) {
  const row = await findSale(mine(driverId), orderId)
  const cannot = () => refuse('You can give an order back only before you pick it up.', 'CANNOT_RELEASE')
  const letGo = async (tx: Prisma.TransactionClient) => {
    const { count } = await tx.beautySale.updateMany({ where: { orderId, driverId }, data: { driverId: null } })
    if (!count) throw cannot()
  }
  if (row.order.status === deliveryStates[0]) {
    await changeOrderStatus({ module, flow: releaseFlow, id: orderId, to: 'ready', actorId: driverId, reason, alsoSave: letGo })
  } else {
    await db.$transaction(async (tx) => {
      // First, so that a move by the same partner waits. Then the status is read.
      await letGo(tx)
      const { status } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
      if (status !== 'ready') throw cannot()
    })
  }
  calls.giveBack(orderId, driverId)
  void askRiders(orderId)
  logger.info({ orderId, driverId, reason }, 'A delivery partner gave a Beauty order back')
  return null
}

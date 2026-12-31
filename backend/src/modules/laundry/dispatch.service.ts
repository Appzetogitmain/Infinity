import type { Address } from '@contracts/addresses'
import type { FailTask, LaundryTaskDto, ListTasks, MoveTask } from '@contracts/laundry/driver'
import type { LaundryState } from '@contracts/laundry/states'
import { db } from '@/config/database'
import { riderCalls } from '@/core/dispatch/calls'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus } from '@/core/orders/orders.service'
import { readyDriver } from '@/core/partners-kyc/drivers'
import { getCaptainPay } from '@/core/settings/captain-pay'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addBags, bookJourney, handOver, openTask, wasDone } from './custody'
import { laundryFlow } from './laundry.flow'
import { firstWindow, HOUR, windowStart } from './rules'
import { getSettings } from './settings.service'
import { timesOf, withShop } from './shops.service'
import { closeTasks, dueOf, lock, MODULE, peopleOf, personOf, refuse, type Tx } from './store'
import { ASK_BEFORE, askCaptains, closeCaptains, FRESH_LOCATION, moment, tellCustomer, tellShop } from './tell'

/**
 * Journeys. A captain and the shop's own rider do the same steps. What happens at the customer's door is confirmed by the
 * rider with the customer's code; what happens at the shop is confirmed by the shop, which scans the bags in and out.
 */

export const calls = riderCalls()
const MAX_WRONG_CODES = 5
const live = ['assigned', 'arrived', 'carrying']
const parts = { order: { include: { shop: true, order: true, bagList: true } } } as const satisfies Prisma.LaundryTaskInclude
type Row = Prisma.LaundryTaskGetPayload<{ include: typeof parts }>
/** Whose journeys: those of a captain, or those of someone who works at a shop. */
export type Rider = { driverId: string } | { staffId: string }
const idOf = (rider: Rider) => ('driverId' in rider ? rider.driverId : rider.staffId)

/** Someone who does not have the journey does not need the customer's number or exact address. */
async function toDtos(rows: Row[], isTheirs: boolean): Promise<LaundryTaskDto[]> {
  const people = await peopleOf(rows.map(({ order }) => order.order.customerId))
  return rows.map((task) => {
    const { order } = task
    const { shop } = order
    const customer = personOf(order, people)
    const address = (task.leg === 'pickup' ? order.pickupAddress : order.returnAddress) as Address
    const bags = order.bagList.filter(({ code }) => task.bagCodes.includes(code))
    const status = order.order.status as LaundryState
    const isUnprocessed = status === 'return_requested' || status === 'returning' || status === 'returned'
    return {
      id: task.id, orderId: task.orderId, number: order.number, leg: task.leg as 'pickup', attempt: task.attempt, status: task.status as 'open', isUnprocessed, windowAt: task.windowAt.toISOString(), distanceKm: task.distanceKm,
      payPaise: task.payPaise, bags: task.bagCodes.length || order.bags, bagCodes: task.bagCodes, rack: [...new Set(bags.map(({ rack }) => rack).filter(Boolean))].join(', '), note: task.leg === 'pickup' ? order.note : '',
      shop: { name: shop.name, address: [shop.addressLine, shop.area, shop.city].filter(Boolean).join(', '), phone: shop.phone, location: { latitude: shop.latitude, longitude: shop.longitude } },
      customer: { name: isTheirs ? customer.name.split(' ')[0]! : '', phone: isTheirs ? customer.phone : null }, address: isTheirs ? address : { ...address, line: address.landmark.length > 2 ? address.landmark : 'Exact address after you accept', landmark: '', label: '' },
      cashPaise: task.status === 'done' ? task.cashPaise : task.leg === 'return' && order.payBy === 'cash' && !isUnprocessed ? dueOf(order) : 0, failReason: task.failReason,
      askedAt: calls.askedAt(task.id, new Date(Math.max(task.createdAt.getTime(), task.windowAt.getTime() - ASK_BEFORE)))!.toISOString(), createdAt: task.createdAt.toISOString(), doneAt: task.doneAt?.toISOString() ?? null,
    }
  })
}

async function findTask(rider: Rider, id: string) {
  const row = await db.laundryTask.findFirst({ where: { id, ...rider }, include: parts })
  if (!row) throw ApiError.notFound('Order')
  return row
}
export const getTask = async (rider: Rider, id: string) => (await toDtos([await findTask(rider, id)], true))[0]!
export async function listTasks(rider: Rider, { group, status, limit }: ListTasks) {
  const wanted = group === 'live' ? { status: { in: live } } : status ? { status: 'done' } : {}
  return toDtos(await db.laundryTask.findMany({ where: { ...rider, ...wanted }, include: parts, orderBy: group === 'live' ? { windowAt: 'asc' } : { createdAt: 'desc' }, take: limit }), true)
}

/** Journeys near the captain that nobody has taken and that begin soon, nearest first. None while they have one. */
export async function offers(driverId: string) {
  const { latitude, longitude, locatedAt } = await readyDriver(driverId, 'laundry')
  if (latitude === null || longitude === null || !locatedAt || Date.now() - locatedAt.getTime() > FRESH_LOCATION) throw refuse('Turn on location to see orders near you.', 'LOCATION_NEEDED')
  if (await db.laundryTask.count({ where: { driverId, status: { in: live } } })) return []
  const { offerKm } = await getSettings()
  const rows = await db.laundryTask.findMany({ where: { by: 'infinity', status: 'open', windowAt: { lte: new Date(Date.now() + ASK_BEFORE) } }, include: parts, orderBy: { windowAt: 'asc' }, take: 500 })
  const near = rows
    .filter(({ id }) => !calls.hasGivenBack(id, driverId))
    .map((row) => ({ row, meters: metersBetween(row.leg === 'pickup' ? (row.order.pickupAddress as Address).location : row.order.shop, { latitude, longitude }) }))
    .filter(({ meters }) => meters <= offerKm * 1000).sort((a, b) => a.meters - b.meters).slice(0, 20)
  return toDtos(near.map(({ row }) => row), false)
}

/** Only one captain gets it, even when several tap at the same moment. */
export async function accept(driverId: string, id: string) {
  await readyDriver(driverId, 'laundry')
  await db.$transaction(async (tx) => {
    // Two accepts by one captain wait for each other, so they cannot end up with two journeys.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`laundry_driver|${driverId}`}))`
    if (await tx.laundryTask.count({ where: { driverId, status: { in: live }, id: { not: id } } })) throw refuse('Finish the order you have before you take another.', 'HAS_ORDER')
    const { count } = await tx.laundryTask.updateMany({ where: { id, by: 'infinity', status: 'open' }, data: { driverId, status: 'assigned', assignedAt: new Date() } })
    // The same tap sent twice finds that it is theirs already.
    if (!count && !(await tx.laundryTask.count({ where: { id, driverId, status: { in: live } } }))) throw refuse('This order is no longer available.', 'ORDER_TAKEN')
  })
  closeCaptains(id, driverId)
  const task = await getTask({ driverId }, id)
  tellCustomer(task.orderId, task.leg === 'pickup' ? 'Your rider is assigned' : 'A rider brings it back', `Order ${task.number}`)
  return task
}

async function checkCode(task: Row, code: string | undefined) {
  if (task.wrongCodes >= MAX_WRONG_CODES) throw refuse('Too many wrong codes. Contact support: they check who it is and confirm the handover.', 'TOO_MANY_CODES')
  if (code === task.code) return
  // Saved by itself, so it also counts when the rest is refused.
  if (code) await db.laundryTask.update({ where: { id: task.id }, data: { wrongCodes: { increment: 1 } } })
  throw ApiError.validation({ code: `${code ? 'This code is not right. ' : ''}${task.leg === 'pickup' ? 'Ask the customer for the pickup code.' : 'Ask the customer for the delivery code. The pickup code is not valid here.'}` })
}

/** Money taken at the door. The shop's own rider brings it to the shop, a captain hands it in to Infinity. */
async function takeCash(tx: Tx, task: Row, cashPaise: number, operation: string) {
  const row = await lock(tx, task.orderId)
  const due = dueOf(row)
  if (!due) {
    if (cashPaise) throw refuse('This is already paid. Do not take cash.', 'ALREADY_PAID')
    return 0
  }
  if (row.payBy !== 'cash') throw refuse('This is not paid yet. The customer can pay in the app now, then try again.', 'NOT_PAID')
  if (cashPaise !== due) throw ApiError.validation({ cashPaise: `Take Rs ${(due / 100).toFixed(2)} from the customer.` })
  const isShop = task.staffId !== null
  await tx.laundryOrder.update({ where: { orderId: task.orderId }, data: { paidPaise: { increment: due }, ...(isShop ? { offlinePaise: { increment: due } } : {}) } })
  if (isShop) await tx.laundryReceipt.create({ data: { orderId: task.orderId, shopId: row.shopId, method: 'cash', amountPaise: due, note: 'Taken at the door', takenBy: task.staffId!, operation } })
  return due
}

/** Where the order goes when a journey to the customer is over. The rest of a split order is still in the shop. */
async function afterReturn(tx: Tx, orderId: string): Promise<'delivered' | 'ready' | 'processing'> {
  const [bags, items] = await Promise.all([
    tx.laundryBag.count({ where: { orderId, kind: 'out', holder: { not: 'customer' } } }), tx.laundryItem.count({ where: { orderId, isAccepted: true, stage: { not: 'packed' } } }),
  ])
  return items ? 'processing' : bags ? 'ready' : 'delivered'
}

export async function moveTask(rider: Rider, id: string, input: MoveTask) {
  const task = await findTask(rider, id)
  const { orderId } = task
  const holderId = idOf(rider)
  if (input.to !== 'arrived' && (await wasDone(input.operation))) return getTask(rider, id)
  const change = async (tx: Tx, from: string[], data: Prisma.LaundryTaskUpdateManyMutationInput) => {
    const { count } = await tx.laundryTask.updateMany({ where: { id, ...rider, status: { in: from } }, data })
    if (!count) throw refuse('This order was just updated. Please refresh.', 'ORDER_CHANGED')
  }

  if (input.to === 'arrived') {
    if (task.status === 'arrived') return getTask(rider, id)
    await db.$transaction((tx) => change(tx, ['assigned'], { status: 'arrived', arrivedAt: new Date() }))
    if (task.leg === 'pickup') tellCustomer(orderId, 'Your rider is here', 'Count your bags together and say the pickup code.')
    return getTask(rider, id)
  }

  if (input.to === 'carrying') {
    if (task.leg !== 'pickup') throw refuse('The shop scans the bags when it gives them to you.', 'SHOP_SCANS')
    await checkCode(task, input.code)
    await changeOrderStatus({
      module: MODULE, flow: laundryFlow, id: orderId, to: 'collected', actorId: holderId,
      alsoSave: async (tx) => {
        await lock(tx, orderId)
        await change(tx, ['arrived'], { status: 'carrying', bagCodes: input.bagCodes, proof: input.photo })
        await addBags(tx, orderId, input.bagCodes, 'in', 'customer')
        await handOver(tx, { orderId, taskId: id, from: 'customer', to: 'rider', toId: holderId, bagCodes: input.bagCodes, proof: 'code', photo: input.photo, operation: input.operation })
      },
    })
    tellCustomer(orderId, 'Collected', `${input.bagCodes.length} ${input.bagCodes.length === 1 ? 'bag' : 'bags'}: ${input.bagCodes.join(', ')}. We confirm the weight and ask before charging more.`)
    tellShop(task.order.shopId, orderId, 'Bags are on the way', `Order ${task.order.number}, ${input.bagCodes.length} bags.`)
    return getTask(rider, id)
  }

  if (task.leg !== 'return') throw refuse('The shop scans the bags when you bring them.', 'SHOP_SCANS')
  if (task.status !== 'carrying') throw refuse('Take the bags from the shop first.')
  await checkCode(task, input.code)
  const isUnprocessed = task.order.order.status === 'returning'
  const finish = async (tx: Tx) => {
    const cashPaise = isUnprocessed ? 0 : await takeCash(tx, task, input.cashPaise, input.operation)
    await change(tx, ['carrying'], { status: 'done', doneAt: new Date(), cashPaise, proof: input.photo })
    await bookJourney(tx, id)
    await handOver(tx, { orderId, taskId: id, from: 'rider', fromId: holderId, to: 'customer', bagCodes: task.bagCodes, proof: 'code', photo: input.photo, operation: input.operation })
  }
  if (isUnprocessed) {
    await changeOrderStatus({ module: MODULE, flow: laundryFlow, id: orderId, to: 'returned', actorId: holderId, alsoSave: finish })
  } else {
    await finishReturn(orderId, holderId, finish)
  }
  tellCustomer(orderId, isUnprocessed ? 'Your things are back' : 'Delivered', isUnprocessed ? `Order ${task.order.number} was returned without work.` : 'Check your items. You can report a problem in the order.')
  return getTask(rider, id)
}

/** Decides the next state behind the lock of the order, because the shop can pack the rest at the same moment. */
export async function finishReturn(orderId: string, actorId: string, finish: (tx: Tx) => Promise<void>) {
  const items = await db.laundryItem.count({ where: { orderId, isAccepted: true, stage: { not: 'packed' } } })
  const task = await db.laundryTask.findFirst({ where: { orderId, leg: 'return', status: 'carrying' }, select: { bagCodes: true } })
  const bags = await db.laundryBag.count({ where: { orderId, kind: 'out', holder: { not: 'customer' }, code: { notIn: task?.bagCodes ?? [] } } })
  const to = items ? 'processing' : bags ? 'ready' : 'delivered'
  await changeOrderStatus({
    module: MODULE, flow: laundryFlow, id: orderId, to, actorId,
    alsoSave: async (tx) => {
      await finish(tx)
      if ((await afterReturn(tx, orderId)) !== to) throw refuse('This order was just updated. Please try again.', 'ORDER_CHANGED')
    },
  })
}

/** Before the bags are taken. The others are asked again. */
export async function release(rider: Rider, id: string, reason: string) {
  const task = await findTask(rider, id)
  const { count } = await db.laundryTask.updateMany({ where: { id, ...rider, status: { in: ['assigned', 'arrived'] } }, data: { status: 'open', driverId: null, staffId: null, assignedAt: null, arrivedAt: null } })
  if (!count) throw refuse('You can give an order back only before you take the bags.', 'CANNOT_RELEASE')
  if ('driverId' in rider) {
    calls.giveBack(id, rider.driverId)
    askCaptains(id)
  }
  tellShop(task.order.shopId, task.orderId, 'A rider gave it back', `Order ${task.order.number}: ${reason}`)
  return null
}

/**
 * It did not work out. Before the collection a new attempt is planned. With the bags of a return, the rider brings them back
 * to the shop, and the journey ends only when the shop has scanned them.
 */
export async function fail(rider: Rider, id: string, { reason, note }: FailTask) {
  const task = await findTask(rider, id)
  const failReason = [reason.replaceAll('_', ' '), note].filter(Boolean).join(': ')
  if (task.status === 'carrying') {
    // Also on the way to a closed shop: the rider keeps the bags, and support decides where they go.
    await db.laundryTask.updateMany({ where: { id, status: 'carrying' }, data: { failReason } })
    tellShop(task.order.shopId, task.orderId, task.leg === 'return' ? 'Could not deliver' : 'Problem with a pickup', `Order ${task.order.number}: ${failReason}. The rider still has the bags.`)
    if (task.leg === 'return') tellCustomer(task.orderId, 'We could not deliver', 'Your bags go back to the shop. Choose a new time with the shop.')
    return getTask(rider, id)
  }
  const shop = await db.laundryShop.findUniqueOrThrow({ where: { id: task.order.shopId }, include: withShop })
  const next = firstWindow(timesOf(shop), Date.now() + HOUR)
  const { delivery } = await getCaptainPay()
  const again = await db.$transaction(async (tx) => {
    const { count } = await tx.laundryTask.updateMany({ where: { id, ...rider, status: { in: ['assigned', 'arrived'] } }, data: { status: 'failed', failReason, doneAt: new Date() } })
    if (!count) throw refuse('This order was just updated. Please refresh.', 'ORDER_CHANGED')
    const windowAt = next ? new Date(windowStart(next.day, next.hour)) : task.windowAt
    if (task.leg === 'pickup') await tx.laundryOrder.update({ where: { orderId: task.orderId }, data: { startAt: windowAt } })
    return openTask(tx, delivery, task.order, task.leg as 'pickup', windowAt, task.bagCodes)
  })
  tellCustomer(task.orderId, task.leg === 'pickup' ? 'We could not collect it' : 'Your delivery is later', `New time: ${moment(again.windowAt)}. You can change it in the order.`)
  tellShop(task.order.shopId, task.orderId, 'A journey did not work out', `Order ${task.order.number}: ${failReason}`)
  return null
}

/* ---------- Called by the other parts ---------- */

export async function closeTasksAndTell(orderId: string) {
  const open = await db.laundryTask.findMany({ where: { orderId, status: { in: ['open', 'assigned', 'arrived'] } } })
  await closeTasks(db, orderId)
  for (const { id, driverId, status } of open) if (status === 'open' || driverId) closeCaptains(id)
}
/** Captains are asked shortly before the new time, not for the old one. */
export async function customerMoved(orderId: string) {
  for (const { id } of await db.laundryTask.findMany({ where: { orderId, status: 'open' } })) {
    closeCaptains(id)
    askCaptains(id)
  }
}

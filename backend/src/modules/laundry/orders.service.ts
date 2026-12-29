import type { AnswerQuote, ChangeAddress, CheckedBook, HomeDto, LaundryState, OrderCard, Window } from '@contracts/laundry'
import { isOver, laundryStates } from '@contracts/laundry/states'
import { db } from '@/config/database'
import { metersBetween } from '@/core/location/geo'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { getCaptainPay } from '@/core/settings/captain-pay'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dueFor, freeWindows, make, takeWindow } from './cart.service'
import { openOffers } from './coupons.service'
import { isBusy } from './access'
import { routeOf } from './custody'
import { closeTasksAndTell, customerMoved } from './dispatch.service'
import { laundryFlow } from './laundry.flow'
import { lockPlan } from './plans.left'
import { currentPlan } from './plans.service'
import { getSettings } from './settings.service'
import { mustSellShop } from './shops.service'
import { cancelRefund, HOUR, windowStart, WINDOW } from './rules'
import { canChangeAddress, cardDto, dueOf, findOrder, isPayable, keptOf, lock, MODULE, newCode, newNumber, orderDto, refuse, small, totalOf, settleExcess, undoBill, type Tx } from './store'
import { tellAccount, tellShop } from './tell'

/** What a customer does with an order. */

const mine = (customerId: string): Prisma.LaundryOrderWhereInput => ({ order: { customerId } })
export const get = async (customerId: string, id: string) => orderDto(await findOrder(mine(customerId), id), true)

export async function book(customerId: string, input: CheckedBook, idempotencyKey: string, repeat?: { subscriptionId: string; day: string }) {
  // The same tap sent twice gets the first order, whatever the prices are by now.
  const before = await db.order.findUnique({ where: { customerId_idempotencyKey: { customerId, idempotencyKey } } })
  if (before) return get(customerId, before.id)

  if (input.kind === 'visit' && !input.pickupAddress) throw ApiError.validation({ pickupAddress: 'Choose where the professional should come.' })
  if (input.kind === 'collect' && !input.isSelfDrop && !input.pickupAddress) throw ApiError.validation({ pickupAddress: 'Choose where we collect it.' })
  if (input.kind === 'collect' && !input.isSelfCollect && !(input.returnAddress ?? input.pickupAddress)) throw ApiError.validation({ returnAddress: 'Choose where we bring it back.' })
  const returnAddress = input.isSelfCollect || input.kind === 'visit' ? null : (input.returnAddress ?? input.pickupAddress)
  const made = await make(customerId, { ...input, returnAddress })
  if (made.problem) throw refuse(made.problem, 'CANNOT_BOOK')
  if (made.bill.totalPaise !== input.expectedPaise) throw refuse('The price has changed. Please look at the new total.', 'PRICE_CHANGED')
  if (input.payBy === 'cash' && !made.shop.takesCash) throw ApiError.validation({ payBy: 'This shop does not take cash.' })

  const { shop, bill } = made
  const due = dueFor(shop, input.start, made.hours, input.kind)
  const dueAt = new Date(windowStart(due.day, due.hour))
  const startAt = new Date(windowStart(input.start.day, input.start.hour))
  const order = await createOrder({
    module: MODULE, flow: laundryFlow, customerId, totalPaise: bill.totalPaise, idempotencyKey,
    alsoSave: async (tx, { id: orderId }) => {
      await takeWindow(tx, shop, input.start, made.grams, made.settings.daysAhead)
      if (input.subscriptionId) await lockPlan(tx, input.subscriptionId)
      // Once more behind the locks: the last kilo of a plan and the last use of a coupon are given once.
      const now = await make(customerId, { ...input, returnAddress }, tx, true)
      if (now.problem || now.bill.totalPaise !== bill.totalPaise) throw refuse(now.problem || 'The price has changed. Please look at the new total.', 'PRICE_CHANGED')
      await tx.laundryOrder.create({
        data: {
          orderId, number: newNumber('LND'), shopId: shop.id, kind: input.kind, pickupBy: input.isSelfDrop ? 'counter' : shop.pickupBy, returnBy: input.isSelfCollect ? 'counter' : shop.returnBy,
          ...(input.pickupAddress ? { pickupAddress: input.pickupAddress } : {}), ...(returnAddress ? { returnAddress } : {}), startAt, dueAt, firstDueAt: dueAt, isExpress: input.isExpress, expressBps: shop.expressBps,
          // A price that is given after inspection cannot be agreed before it.
          isFirm: input.isFirm && made.lines.every(({ rate }) => rate.unit !== 'quote'), bags: input.bags, grams: made.grams, preferences: input.preferences, preferencePaise: made.preferencePaise, note: input.note, photos: input.photos,
          spendLimitPaise: input.spendLimitPaise, servicePaise: bill.servicePaise, pickupPaise: bill.pickupPaise, returnPaise: bill.returnPaise, platformPaise: bill.platformPaise, discountPaise: bill.discountPaise, coveredPaise: made.coveredPaise,
          estimatePaise: bill.totalPaise, payBy: input.payBy, commissionBps: made.commissionBps, tripFeePaise: made.settings.tripFeePaise, startCode: input.kind === 'visit' ? newCode() : '', subscriptionId: input.subscriptionId,
          items: {
            create: made.lines.map(({ rate, quantity, note, linePaise, covered }) => ({
              rateId: rate.id, service: rate.service, name: rate.name, unit: rate.unit, pricePaise: rate.pricePaise, expressPaise: rate.expressPaise, minimum: rate.minimum, declared: quantity, linePaise, coveredBy: covered, condition: note, dueAt,
            })),
          },
          ...(made.coupon ? { couponUse: { create: { couponId: made.coupon.id, customerId, isOurs: made.coupon.shopId === null, paise: bill.discountPaise } } } : {}),
          ...(input.subscriptionId
            ? { planUses: { create: { subscriptionId: input.subscriptionId, grams: made.usedGrams, pieces: made.usedPieces, pickups: made.usesPickup ? 1 : 0, day: repeat ? new Date(`${repeat.day}T00:00:00Z`) : null } } }
            : {}),
        },
      })
    },
  })
  tellShop(shop.id, order.id, 'New laundry order', `Answer within ${made.settings.answerMinutes} minutes.`)
  return get(customerId, order.id)
}

const groups: Record<'active' | 'scheduled' | 'completed' | 'cancelled', readonly LaundryState[]> = {
  active: laundryStates.filter((state) => !isOver(state) && state !== 'pending' && state !== 'accepted'), scheduled: ['pending', 'accepted'], completed: ['completed'], cancelled: ['cancelled', 'declined', 'expired', 'returned'],
}
export async function list(customerId: string, group: keyof typeof groups): Promise<OrderCard[]> {
  const rows = await db.laundryOrder.findMany({ where: { order: { customerId, status: { in: [...groups[group]] } } }, include: small, orderBy: { createdAt: 'desc' }, take: 100 })
  return rows.map(cardDto)
}
export async function home(customerId: string): Promise<HomeDto> {
  const [settings, rows, subscription, coupons, recent] = await Promise.all([
    getSettings(), db.laundryOrder.findMany({ where: { order: { customerId, status: { in: laundryStates.filter((state) => !isOver(state)) } } }, include: small, orderBy: { startAt: 'asc' }, take: 10 }), currentPlan(customerId), openOffers(),
    db.laundryOrder.findMany({ where: { order: { customerId, status: 'completed' } }, include: small, orderBy: { createdAt: 'desc' }, take: 5 }),
  ])
  return { banners: settings.banners, active: rows.map(cardDto), subscription, coupons, recent: recent.map(cardDto) }
}

/** Before anything was handed over. When a rider collected it at the same moment, the handover counts and this is refused. */
export async function cancel(customerId: string, id: string, reason: string) {
  const row = await findOrder(mine(customerId), id)
  const status = row.order.status as LaundryState
  if (status !== 'pending' && status !== 'accepted') throw refuse('The shop has your things already. You can ask for them back.', 'CANNOT_CANCEL')
  let isOnTheWay = false
  await changeOrderStatus({
    module: MODULE, flow: laundryFlow, id, to: 'cancelled', actorId: customerId, reason,
    alsoSave: async (tx, order) => {
      const now = await lock(tx, id)
      isOnTheWay = (await tx.laundryTask.count({ where: { orderId: id, leg: 'pickup', status: { in: ['assigned', 'arrived'] } } })) > 0
      const fee = keptOf(now) - cancelRefund(keptOf(now), order.status as LaundryState, now.tripFeePaise, isOnTheWay)
      await undoBill(tx, id, fee, `Laundry order ${now.number} was cancelled`)
    },
  })
  await closeTasksAndTell(id)
  tellShop(row.shopId, id, 'Order cancelled', `Order ${row.number} was cancelled by the customer.`)
  return get(customerId, id)
}

/** Nothing was washed yet: everything goes back as it came. The order ends only when the bags are with the customer. */
export async function askBack(customerId: string, id: string, reason: string) {
  const row = await findOrder(mine(customerId), id)
  await returnUnprocessed(id, customerId, reason)
  tellShop(row.shopId, id, 'Return asked', `Do not start order ${row.number}. The customer wants it back.`)
  return get(customerId, id)
}
export async function returnUnprocessed(id: string, actorId: string | undefined, reason: string) {
  await changeOrderStatus({
    module: MODULE, flow: laundryFlow, id, to: 'return_requested', ...(actorId ? { actorId } : {}), reason,
    alsoSave: async (tx) => {
      const now = await lock(tx, id)
      await tx.laundryQuote.updateMany({ where: { orderId: id, status: 'sent' }, data: { status: 'rejected', answeredAt: new Date(), answer: reason, ...(actorId ? { answeredBy: actorId } : {}) } })
      await undoBill(tx, id, now.tripFeePaise, `Laundry order ${now.number} was not done`)
    },
  })
}

/* ---------- The quote ---------- */

type QuoteTerms = { servicePaise: number; discountPaise: number; coveredPaise: number; commissionBps: number; grams: number }
/** The bill of this version is the bill of the order from now on. What was paid too much goes back. */
export async function applyQuote(tx: Tx, orderId: string, version: number, answer: { by: string | null; text: string }) {
  await lock(tx, orderId)
  const { count } = await tx.laundryQuote.updateMany({ where: { orderId, version, status: 'sent' }, data: { status: 'approved', answeredAt: new Date(), answeredBy: answer.by, answer: answer.text } })
  if (!count) throw refuse('There is a newer quote. Please look at it first.', 'STALE_QUOTE')
  const quote = await tx.laundryQuote.findUniqueOrThrow({ where: { orderId_version: { orderId, version } } })
  const { servicePaise, discountPaise, coveredPaise, commissionBps, grams } = quote.bill as QuoteTerms
  await tx.laundryOrder.update({ where: { orderId }, data: { servicePaise, discountPaise, coveredPaise, commissionBps, grams, dueAt: quote.dueAt, remindedAt: null } })
  await tx.laundryItem.updateMany({ where: { orderId }, data: { dueAt: quote.dueAt } })
  await tx.laundryPlanUse.updateMany({ where: { orderId, status: 'held' }, data: { status: 'used' } })
  await settleExcess(tx, orderId, 'The final bill was lower')
}

export async function answerQuote(customerId: string, id: string, version: number, { answer, note }: AnswerQuote) {
  const row = await findOrder(mine(customerId), id)
  const latest = row.quotes[0]
  if (!latest || latest.version !== version || latest.status !== 'sent') throw refuse('There is a newer quote. Please look at it first.', 'STALE_QUOTE')
  if (answer === 'approve') {
    await changeOrderStatus({ module: MODULE, flow: laundryFlow, id, to: 'confirmed', actorId: customerId, alsoSave: (tx) => applyQuote(tx, id, version, { by: customerId, text: note }) })
    tellShop(row.shopId, id, 'Quote approved', `Order ${row.number} can start as soon as it is paid.`)
    return get(customerId, id)
  }
  const close = async (tx: Tx, status: 'superseded' | 'rejected') => {
    const { count } = await tx.laundryQuote.updateMany({ where: { orderId: id, version, status: 'sent' }, data: { status, answer: note, answeredBy: customerId, answeredAt: new Date() } })
    if (!count) throw refuse('There is a newer quote. Please look at it first.', 'STALE_QUOTE')
  }
  if (answer === 'correct') {
    await changeOrderStatus({ module: MODULE, flow: laundryFlow, id, to: row.kind === 'visit' ? 'arrived' : 'received', actorId: customerId, reason: note, alsoSave: (tx) => close(tx, 'superseded') })
  } else {
    await changeOrderStatus({
      module: MODULE, flow: laundryFlow, id, to: row.kind === 'visit' ? 'cancelled' : 'return_requested', actorId: customerId, reason: note || 'The customer said no to the quote',
      alsoSave: async (tx) => {
        await close(tx, 'rejected')
        const now = await lock(tx, id)
        await undoBill(tx, id, now.tripFeePaise, `Laundry order ${now.number} was not done`)
      },
    })
  }
  tellShop(row.shopId, id, answer === 'correct' ? 'Please check again' : 'Quote refused', `Order ${row.number}${note ? `: ${note}` : ''}`)
  return get(customerId, id)
}

/** The windows that this order could move to. */
export async function windows(customerId: string, id: string) {
  const row = await findOrder(mine(customerId), id)
  const [shop, { daysAhead }] = await Promise.all([mustSellShop(row.shopId), getSettings()])
  return freeWindows(db, shop, row.grams, daysAhead, id)
}
/** The new time is taken before the old one is given up, in one step. When it fails, the old one stays. */
export async function move(customerId: string, id: string, start: Window) {
  const row = await findOrder(mine(customerId), id)
  if (!['pending', 'accepted'].includes(row.order.status)) throw refuse('It was collected already.', 'CANNOT_MOVE')
  const [shop, settings] = await Promise.all([mustSellShop(row.shopId), getSettings()])
  const work = Math.max(0, (row.dueAt.getTime() - row.startAt.getTime() - WINDOW) / HOUR)
  const due = dueFor(shop, start, work, row.kind as 'collect' | 'visit')
  await db.$transaction(async (tx) => {
    await lock(tx, id)
    if (await tx.laundryTask.count({ where: { orderId: id, leg: 'pickup', status: { in: ['assigned', 'arrived', 'carrying'] } } })) throw refuse('A rider is on the way. Please call the rider.', 'CANNOT_MOVE')
    await takeWindow(tx, shop, start, row.grams, settings.daysAhead, id)
    const startAt = new Date(windowStart(start.day, start.hour))
    const dueAt = new Date(windowStart(due.day, due.hour))
    await tx.laundryOrder.update({ where: { orderId: id }, data: { startAt, dueAt, firstDueAt: dueAt } })
    await tx.laundryItem.updateMany({ where: { orderId: id }, data: { dueAt } })
    await tx.laundryTask.updateMany({ where: { orderId: id, leg: 'pickup', status: 'open' }, data: { windowAt: startAt } })
  })
  await customerMoved(id)
  // The professional may be somewhere else at the new time, so the shop chooses again.
  const isFree = !row.assignedStaffId || !(await isBusy(row.assignedStaffId, new Date(windowStart(start.day, start.hour)), id))
  if (!isFree) await db.laundryOrder.update({ where: { orderId: id }, data: { assignedStaffId: null } })
  tellShop(row.shopId, id, 'New time', `The customer moved order ${row.number}.${isFree ? '' : ' Choose who goes.'}`)
  return get(customerId, id)
}

/** Another door. The fees of a shop do not depend on the distance, so the customer's bill stays the same. */
export async function changeAddress(customerId: string, id: string, { leg, address }: ChangeAddress) {
  const row = await findOrder(mine(customerId), id)
  const [settings, { delivery }] = await Promise.all([getSettings(), getCaptainPay()])
  if (metersBetween(row.shop, address.location) > row.shop.radiusKm * 1000) throw ApiError.validation({ address: `This shop comes only to addresses within ${row.shop.radiusKm} km.` })
  const task = await db.$transaction(async (tx) => {
    await lock(tx, id)
    const now = await findOrder(mine(customerId), id, tx)
    if (!canChangeAddress(now, leg)) throw refuse('It is too late to change this address here. Please call the shop.', 'CANNOT_CHANGE')
    await tx.laundryOrder.update({ where: { orderId: id }, data: leg === 'pickup' ? { pickupAddress: address } : { returnAddress: address } })
    await tx.orderEvent.create({ data: { orderId: id, fromStatus: now.order.status, toStatus: now.order.status, actorId: customerId, reason: leg === 'return' ? 'New return address' : row.kind === 'visit' ? 'New address for the visit' : 'New pickup address' } })
    const running = now.tasks.find((one) => one.leg === leg && ['open', 'assigned', 'arrived'].includes(one.status))
    return running && tx.laundryTask.update({ where: { id: running.id }, data: routeOf(row.shop, address, running.by, settings, delivery) })
  })
  if (task?.driverId) tellAccount(task.driverId, task.id, 'New address', `The customer changed the address of order ${row.number}. Look at it before you go.`)
  tellShop(row.shopId, id, 'New address', `The customer changed the ${leg === 'return' ? 'return' : row.kind === 'visit' ? 'visit' : 'pickup'} address of order ${row.number}.`)
  return get(customerId, id)
}

/** The customer takes what is ready now and the rest later, without a second fee. */
export async function agreeToSplit(customerId: string, id: string) {
  const { count } = await db.laundryOrder.updateMany({ where: { orderId: id, kind: 'collect', order: { customerId, status: { in: ['confirmed', 'processing', 'quality_check'] } } }, data: { hasSplitConsent: true } })
  if (!count) throw refuse('This cannot be split now.')
  return get(customerId, id)
}

export async function review(customerId: string, id: string, { stars, text }: { stars: number; text: string }) {
  const row = await findOrder(mine(customerId), id)
  if (!['delivered', 'completed'].includes(row.order.status)) throw refuse('Rate it when it is back.', 'TOO_EARLY')
  if (row.review) throw refuse('You already rated this order.', 'ALREADY_RATED')
  await db.$transaction([
    db.laundryReview.create({ data: { orderId: id, shopId: row.shopId, customerId, stars, text } }), db.laundryShop.update({ where: { id: row.shopId }, data: { ratingSum: { increment: stars }, ratingCount: { increment: 1 } } }),
  ])
  return get(customerId, id)
}

/* ---------- Paying ---------- */

export async function amountDue(tx: Tx, orderId: string) {
  const row = await tx.laundryOrder.findUniqueOrThrow({ where: { orderId }, include: { order: true } })
  const due = dueOf(row)
  if (!isPayable(row.order.status as LaundryState)) throw refuse('This order cannot be paid now.', 'NOT_PAYABLE')
  if (!due) throw refuse('This is already paid.', 'ALREADY_PAID')
  return due
}

/** False when it is not needed any more, such as a payment for an old quote: the money then goes to the wallet. */
export async function onPaid(tx: Tx, orderId: string, amountPaise: number) {
  const row = await lock(tx, orderId)
  const { status } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { status: true } })
  if (!isPayable(status as LaundryState) || dueOf(row) < amountPaise) return false
  const paid = await tx.laundryOrder.update({ where: { orderId }, data: { paidPaise: { increment: amountPaise } } })
  if (totalOf(paid) === keptOf(paid)) tellShop(row.shopId, orderId, 'Paid', `Order ${row.number} is paid${status === 'confirmed' ? '. You can start.' : '.'}`)
  return true
}

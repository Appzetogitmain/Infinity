import type { Board, CheckedWalkIn, CustomerDto, SubscriberDto } from '@contracts/laundry/partner'
import { billOf, conflictIn, services, type ServiceId, type Unit } from '@contracts/laundry'
import { can } from '@contracts/laundry/partner'
import { db } from '@/config/database'
import { dateOf, startOfDate } from '@/core/booking/hours'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import { ApiError } from '@/utils/ApiError'
import type { Access } from './access'
import { addBags, handOver, labels } from './custody'
import { laundryFlow } from './laundry.flow'
import { earnings } from './money.service'
import { gramsOf, priceLines, quantityProblem } from './pricing'
import { HOUR, windowStart, windowsOn } from './rules'
import { dayText, openStates, preferencesOf, timesOf, toDay, withShop } from './shops.service'
import { cardDto, MODULE, newNumber, peopleOf, refuse, small } from './store'
import { get, lateBefore } from './work.service'

/** The counter: walk-in customers, the shop's customers and the first page of a shift. */

/**
 * Someone brings things to the counter and agrees with the price there. A phone that has an account in the Customer app was
 * checked with a code there, so the order shows in that app. Otherwise name and phone are only on the receipt.
 */
export async function walkIn(access: Access, input: CheckedWalkIn, idempotencyKey: string) {
  const shop = await db.laundryShop.findUniqueOrThrow({ where: { id: access.shopId }, include: withShop })
  if (shop.approvalStatus !== 'approved') throw refuse('An admin has to approve the shop first.', 'NOT_APPROVED')
  const lines = input.lines.map(({ rateId, quantity }) => {
    const rate = shop.rates.find(({ id }) => id === rateId)
    if (!rate || rate.unit === 'quote' || !services[rate.service as ServiceId].places.includes('shop')) throw ApiError.validation({ lines: 'Choose from the price list.' })
    const problem = quantityProblem(rate.unit as Unit, quantity)
    if (problem) throw ApiError.validation({ lines: `${rate.name}: ${problem}` })
    return { rate, quantity }
  })
  if (conflictIn(input.preferences)) throw ApiError.validation({ preferences: 'Two of these wishes cannot both be done.' })
  if (!windowsOn(timesOf(shop), input.due.day, Date.now()).includes(input.due.hour)) throw ApiError.validation({ due: 'The shop is not open then.' })
  const priced = priceLines(lines.map(({ rate, quantity }) => ({ service: rate.service as ServiceId, rate: { ...rate, unit: rate.unit as Unit }, quantity })), { isOn: input.isExpress, surchargeBps: shop.expressBps })
  const preferencePaise = preferencesOf(shop).filter(({ id }) => input.preferences.includes(id)).reduce((sum, { pricePaise }) => sum + pricePaise, 0)
  const bill = billOf([...priced.lines.map(({ linePaise }) => linePaise), preferencePaise], { pickupPaise: 0, returnPaise: input.returnAddress ? shop.returnPaise : 0, platformPaise: 0, discountPaise: 0 })
  if (input.paidPaise > bill.totalPaise) throw ApiError.validation({ paidPaise: `The bill is Rs ${(bill.totalPaise / 100).toFixed(2)}.` })
  const account = await db.account.findFirst({ where: { role: 'customer', phone: input.phone }, select: { id: true } })
  const dueAt = new Date(windowStart(input.due.day, input.due.hour))
  const codes = labels('B', input.bags)
  const order = await createOrder({
    module: MODULE, flow: laundryFlow, customerId: account?.id ?? shop.ownerId, totalPaise: bill.totalPaise, idempotencyKey: `counter:${access.shopId}:${idempotencyKey}`,
    alsoSave: async (tx, { id: orderId }) => {
      await tx.laundryOrder.create({
        data: {
          orderId, number: newNumber('LND'), shopId: shop.id, origin: 'counter', pickupBy: 'counter', returnBy: input.returnAddress ? shop.returnBy : 'counter', ...(account ? {} : { guestName: input.name, guestPhone: input.phone }),
          ...(input.returnAddress ? { returnAddress: input.returnAddress } : {}), startAt: new Date(), dueAt, firstDueAt: dueAt, isExpress: input.isExpress, expressBps: shop.expressBps, bags: input.bags,
          grams: Math.round(gramsOf(lines.map(({ rate, quantity }) => ({ unit: rate.unit as Unit, quantity })))), preferences: input.preferences, preferencePaise, note: input.note, servicePaise: bill.servicePaise, returnPaise: bill.returnPaise, estimatePaise: bill.totalPaise,
          // The shop's own sale, paid to the shop: no commission, and nothing for us to pay out.
          payBy: 'cash', commissionBps: 0, paidPaise: input.paidPaise, offlinePaise: input.paidPaise,
          items: {
            create: lines.map(({ rate, quantity }, i) => ({
              rateId: rate.id, service: rate.service, name: rate.name, unit: rate.unit, pricePaise: rate.pricePaise, expressPaise: rate.expressPaise, minimum: rate.minimum, declared: quantity, accepted: quantity,
              received: rate.unit === 'kg' || rate.unit === 'sqft' ? 1 : quantity / 1000, linePaise: priced.lines[i]!.linePaise, dueAt,
            })),
          },
          ...(input.paidPaise ? { receipts: { create: { shopId: shop.id, method: input.method, amountPaise: input.paidPaise, note: 'At the counter', takenBy: access.accountId, operation: `counter:${orderId}` } } } : {}),
        },
      })
      await addBags(tx, orderId, codes, 'in', 'customer')
      await handOver(tx, { orderId, from: 'customer', to: 'shop', toId: access.accountId, bagCodes: codes, proof: 'counter', operation: `counter:${orderId}` })
    },
  })
  // The customer stands here and agreed, so the order goes through its first steps at once. Repeating the request goes on where it stopped.
  for (const [from, to] of [['pending', 'accepted'], ['accepted', 'received'], ['received', 'awaiting_approval'], ['awaiting_approval', 'confirmed']] as const) {
    const { status } = await db.order.findUniqueOrThrow({ where: { id: order.id }, select: { status: true } })
    if (status === from) await changeOrderStatus({ module: MODULE, flow: laundryFlow, id: order.id, to, actorId: access.accountId, reason: 'Agreed at the counter' })
  }
  return get(access, order.id)
}

export async function customers(shopId: string, search: string): Promise<CustomerDto[]> {
  const rows = await db.laundryOrder.findMany({ where: { shopId, order: { status: { notIn: ['pending', 'declined', 'expired'] } } }, select: { guestName: true, guestPhone: true, paidPaise: true, refundPaise: true, createdAt: true, order: { select: { customerId: true } } }, orderBy: { createdAt: 'desc' }, take: 5000 })
  const [people, plans] = await Promise.all([peopleOf(rows.filter(({ guestPhone }) => !guestPhone).map(({ order }) => order.customerId)), db.laundrySubscription.findMany({ where: { shopId, order: { status: 'active' } }, select: { customerId: true } })])
  const all = new Map<string, CustomerDto>()
  for (const row of rows) {
    const person = row.guestPhone ? { name: row.guestName, phone: row.guestPhone } : people.get(row.order.customerId)
    if (!person) continue
    const before = all.get(person.phone)
    all.set(person.phone, {
      id: person.phone, name: before?.name || person.name || 'Customer', phone: person.phone, orders: (before?.orders ?? 0) + 1, spentPaise: (before?.spentPaise ?? 0) + row.paidPaise - row.refundPaise,
      lastAt: before?.lastAt ?? row.createdAt.toISOString(), isSubscriber: !row.guestPhone && plans.some(({ customerId }) => customerId === row.order.customerId),
    })
  }
  const word = search.trim().toLowerCase()
  return [...all.values()].filter(({ name, phone }) => !word || name.toLowerCase().includes(word) || phone.includes(word)).slice(0, 200)
}

export async function subscribers(shopId: string): Promise<SubscriberDto[]> {
  const rows = await db.laundrySubscription.findMany({ where: { shopId, isPaid: true }, include: { order: true, uses: { where: { status: { not: 'released' } } } }, orderBy: { endDay: 'desc' }, take: 500 })
  const people = await peopleOf(rows.map(({ customerId }) => customerId))
  return rows.map((row) => {
    const left = (field: 'grams' | 'pieces' | 'pickups') => Math.max(0, row[field] - row.uses.reduce((sum, use) => sum + use[field], 0))
    const person = people.get(row.customerId)
    return {
      id: row.orderId, customer: { name: person?.name || 'Customer', phone: person?.phone ?? '' }, name: row.name, status: row.order.status, endDay: dayText(row.endDay), leftGrams: left('grams'), leftPieces: left('pieces'), leftPickups: left('pickups'),
      isPaused: row.pausedFrom !== null, weekdays: row.weekdays,
    }
  })
}

export async function board(access: Access): Promise<Board> {
  const { shopId, role } = access
  const count = (...status: string[]) => db.laundryOrder.count({ where: { shopId, order: { status: { in: status } } } })
  const today = startOfDate(dateOf(Date.now()))
  const day = { gte: new Date(today), lt: new Date(today + 24 * HOUR) }
  const isOpen = { shopId, order: { status: { in: openStates.filter((state) => state !== 'delivered') } } }
  const [pending, pickups, received, awaiting, processing, ready, out, late, visits, fittings, subscribed, claims, next] = await Promise.all([
    count('pending'), db.laundryOrder.count({ where: { shopId, kind: 'collect', order: { status: { in: ['accepted', 'collected'] } } } }), count('received', 'arrived'), count('awaiting_approval', 'confirmed'), count('processing', 'quality_check'),
    count('ready', 'return_requested'), count('out_for_delivery', 'returning'), db.laundryOrder.count({ where: { ...isOpen, dueAt: { lt: lateBefore() } } }), db.laundryOrder.count({ where: { ...isOpen, kind: 'visit', startAt: day } }),
    db.laundryAppointment.count({ where: { order: { shopId }, status: 'planned', startAt: day } }), db.laundrySubscription.count({ where: { shopId, order: { status: 'active' }, endDay: { gte: toDay(dateOf(Date.now())) } } }),
    db.laundryClaim.count({ where: { order: { shopId }, status: { in: ['open', 'checking'] } } }), db.laundryOrder.findMany({ where: isOpen, include: small, orderBy: { dueAt: 'asc' }, take: 8 }),
  ])
  let money: Board['money'] = null
  if (can(role, 'money')) {
    const [sold, { duePaise }] = await Promise.all([db.order.aggregate({ where: { module: MODULE, createdAt: day, laundry: { shopId }, status: { notIn: ['cancelled', 'declined', 'expired', 'returned'] } }, _sum: { totalPaise: true } }), earnings(shopId)])
    money = { todayPaise: Number(sold._sum.totalPaise ?? 0), duePaise }
  }
  return { counts: { pending, pickups, received, awaiting, processing, ready, out, late, visits, fittings, subscribers: subscribed, claims }, money, next: can(role, 'orders') ? next.map(cardDto) : [] }
}

import { billOf, conflictIn, services, type MatchQuery, type Match, type Bill, type CheckedCart, type Preview, type ServiceId, type Unit, type Window } from '@contracts/laundry'
import type { Settings } from '@contracts/laundry/admin'
import { db } from '@/config/database'
import { addDays, dateOf } from '@/core/booking/hours'
import { metersBetween } from '@/core/location/geo'
import type { LaundryCoupon, LaundryRate, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import * as coupons from './coupons.service'
import { leftOf } from './plans.left'
import { gramsOf, priceLines, quantityProblem } from './pricing'
import { firstWindow, HOUR, mixedBps, roomProblem, slowest, WINDOW, windowHours, windowsOn, windowStart } from './rules'
import { commissionOf, getSettings } from './settings.service'
import { find, mustSellShop, openStates, preferencesOf, timesOf, type ShopRow } from './shops.service'

/** What an order costs and when it can be done. The same sum is made for the cart and once more when it is booked. */

type Tx = Prisma.TransactionClient
/** A shop needs this long to get ready for a collection or a visit. */
const NOTICE = HOUR

export type Made = {
  shop: ShopRow
  settings: Settings
  lines: { rate: LaundryRate; quantity: number; note: string; linePaise: number; covered: number }[]
  preferencePaise: number
  bill: Bill
  coveredPaise: number
  usedGrams: number
  usedPieces: number
  usesPickup: boolean
  grams: number
  hours: number
  commissionBps: number
  coupon: LaundryCoupon | null
  problem: string
}

/** Checks the cart against the prices, services and rules of now. */
export async function make(customerId: string, cart: CheckedCart, client: Tx = db, isBooking = false): Promise<Made> {
  const [shop, settings] = await Promise.all([mustSellShop(cart.shopId, client), getSettings(client)])
  const place = cart.kind === 'visit' ? 'home' : 'shop'
  const problems: string[] = []
  const chosen = cart.lines.map(({ rateId, quantity, note }) => {
    const rate = shop.rates.find(({ id }) => id === rateId)
    const offer = shop.services.find((one) => one.service === rate?.service && one.isOn && one.approvalStatus === 'approved')
    if (!rate || !offer) throw ApiError.conflict('A service in your cart is not sold any more. Please choose again.', 'CART_CHANGED')
    const name = services[rate.service as ServiceId].name
    if (!offer.places.includes(place)) throw ApiError.conflict(`${name} is not done ${place === 'home' ? 'at home' : 'in the shop'} here.`, 'WRONG_PLACE')
    const wrong = quantityProblem(rate.unit as Unit, quantity)
    if (wrong) throw ApiError.validation({ lines: `${rate.name}: ${wrong}` })
    return { rate, offer, quantity, note }
  })

  const canExpress = shop.expressHours > 0 && chosen.every(({ rate }) => rate.expressPaise > 0 || shop.expressBps > 0)
  if (cart.isExpress && !canExpress) problems.push('Express is not possible for everything in your cart.')
  const clash = conflictIn(cart.preferences)
  if (clash) problems.push('Two of your wishes cannot both be done. Please choose one.')
  const wishes = preferencesOf(shop)
  if (cart.preferences.some((id) => !wishes.some((one) => one.id === id))) problems.push('The shop does not offer one of your wishes any more.')
  const preferencePaise = wishes.filter(({ id }) => cart.preferences.includes(id)).reduce((sum, { pricePaise }) => sum + pricePaise, 0)

  const plan = cart.subscriptionId ? await leftOf(client, cart.subscriptionId, customerId, shop.id) : undefined
  if (plan?.problem) problems.push(plan.problem)
  const express = { isOn: cart.isExpress, surchargeBps: shop.expressBps }
  const priced = priceLines(
    chosen.map(({ rate, quantity }) => ({ service: rate.service as ServiceId, rate: { ...rate, unit: rate.unit as Unit }, quantity })), express, plan && !plan.problem ? { ...plan, extraKgPaise: plan.extraKgPaise } : undefined
  )
  const lines = chosen.map(({ rate, quantity, note }, i) => ({ rate, quantity, note, ...priced.lines[i]! }))
  const servicePaise = lines.reduce((sum, { linePaise }) => sum + linePaise, 0) + preferencePaise
  const hasQuote = chosen.some(({ rate }) => rate.unit === 'quote')

  const usesPickup = Boolean(plan && !plan.problem && plan.pickups > 0 && cart.kind === 'collect')
  const isFree = usesPickup || (shop.freeFromPaise > 0 && servicePaise >= shop.freeFromPaise)
  const fees = {
    pickupPaise: isFree || cart.isSelfDrop ? 0 : shop.pickupPaise,
    returnPaise: isFree || cart.isSelfCollect || cart.kind === 'visit' ? 0 : shop.returnPaise,
    // A pickup that a plan pays for costs nothing more, so a repeating one never becomes a charge.
    platformPaise: usesPickup ? 0 : settings.platformPaise,
  }
  let coupon: LaundryCoupon | null = null
  let discountPaise = 0
  if (cart.coupon) {
    const found = await coupons.check(client, cart.coupon, { shopId: shop.id, customerId, servicePaise }, isBooking)
    coupon = found.row
    discountPaise = found.discountPaise
  }

  if (cart.isSelfDrop && !shop.takesSelfDrop) problems.push('This shop does not take things at the counter.')
  if (cart.kind === 'collect' && !cart.isSelfDrop && shop.pickupBy === 'counter') problems.push('This shop does not collect. You can bring your things to the counter.')
  if (cart.kind === 'collect' && !cart.isSelfCollect && shop.returnBy === 'counter') problems.push('This shop does not deliver. You can fetch your things at the counter.')
  const far = (address: CheckedCart['pickupAddress']) => address !== null && metersBetween(shop, address.location) > shop.radiusKm * 1000
  if (far(cart.pickupAddress) || far(cart.returnAddress)) problems.push(`This shop comes only to addresses within ${shop.radiusKm} km. Choose another address${shop.takesSelfDrop ? ' or bring it to the counter' : ''}.`)
  if (!hasQuote && cart.isFirm && !plan && servicePaise < shop.minimumPaise) problems.push(`The smallest order here is Rs ${shop.minimumPaise / 100}.`)

  return {
    shop, settings, lines, preferencePaise, coveredPaise: priced.coveredPaise, usedGrams: priced.usedGrams, usedPieces: priced.usedPieces, usesPickup, coupon, problem: problems[0] ?? '',
    bill: billOf([servicePaise], { ...fees, discountPaise }),
    grams: Math.round(Math.max(gramsOf(chosen.map(({ rate, quantity }) => ({ unit: rate.unit as Unit, quantity }))), cart.isFirm ? 0 : shop.guessGrams)),
    hours: cart.isExpress ? shop.expressHours : slowest(chosen.map(({ offer }) => offer.hours)),
    commissionBps: mixedBps(chosen.map(({ rate, offer }, i) => ({ paise: priced.lines[i]!.linePaise || 1, bps: commissionOf(settings, rate.service as ServiceId, offer.commissionBps) }))),
  }
}

/* ---------- Time ---------- */

/** What is booked in each window and on each day. An order that is over takes no room. */
async function loadOf(client: Tx, shopId: string, days: string[], exceptOrderId?: string) {
  const first = windowStart(days[0]!, 0)
  const last = windowStart(days.at(-1)!, 24)
  const rows = await client.laundryOrder.findMany({
    where: { shopId, startAt: { gte: new Date(first), lt: new Date(last) }, order: { status: { in: openStates } }, ...(exceptOrderId ? { orderId: { not: exceptOrderId } } : {}) }, select: { startAt: true, grams: true, origin: true },
  })
  return {
    window: (day: string, hour: number) => ({ orders: rows.filter(({ startAt, origin }) => origin === 'app' && startAt.getTime() === windowStart(day, hour)).length }),
    day: (day: string) => {
      const ofDay = rows.filter(({ startAt }) => dateOf(startAt) === day)
      return { orders: ofDay.length, grams: ofDay.reduce((sum, { grams }) => sum + grams, 0) }
    },
  }
}

export async function freeWindows(client: Tx, shop: ShopRow, grams: number, daysAhead: number, exceptOrderId?: string) {
  const today = dateOf(Date.now())
  const days = Array.from({ length: daysAhead }, (_, i) => addDays(today, i))
  const load = await loadOf(client, shop.id, days, exceptOrderId)
  const limits = { perWindow: shop.ordersPerWindow, gramsPerDay: shop.gramsPerDay }
  return days.map((day) => ({ day, hours: windowsOn(timesOf(shop), day, Date.now() + NOTICE).filter((hour) => !roomProblem(load.window(day, hour), load.day(day), { grams }, limits)) }))
}

/** Checks the window once more while the shop is locked, so only one customer gets the last place. */
export async function takeWindow(tx: Tx, shop: ShopRow, start: Window, grams: number, daysAhead: number, exceptOrderId?: string) {
  await tx.$queryRaw`SELECT id FROM laundry_shops WHERE id = ${shop.id}::uuid FOR UPDATE`
  const days = await freeWindows(tx, shop, grams, daysAhead, exceptOrderId)
  if (!days.find(({ day }) => day === start.day)?.hours.includes(start.hour)) throw ApiError.conflict('This time was just taken. Please choose another one.', 'SLOT_TAKEN')
}

/** The promise: the first window after the work is done, counted from the end of the collection. */
export function dueFor(shop: ShopRow, start: Window, hours: number, kind: 'collect' | 'visit'): Window {
  if (kind === 'visit') return start
  const due = firstWindow(timesOf(shop), windowStart(start.day, start.hour) + WINDOW + hours * HOUR)
  if (!due) throw ApiError.conflict('The shop is closed when this would be ready. Please choose another shop.', 'NO_RETURN')
  return due
}

export async function preview(customerId: string, cart: CheckedCart): Promise<Preview> {
  const made = await make(customerId, cart)
  const days = await freeWindows(db, made.shop, made.grams, made.settings.daysAhead)
  const isFull = days.every(({ hours }) => !hours.length)
  return {
    lines: made.lines.map(({ rate, quantity, linePaise, covered }) => ({ rateId: rate.id, name: rate.name, quantity, unit: rate.unit as Unit, linePaise, covered })),
    preferencePaise: made.preferencePaise, bill: made.bill, coveredPaise: made.coveredPaise, days, tripFeePaise: made.settings.tripFeePaise,
    due: cart.start && windowHours.some((hour) => hour === cart.start?.hour) ? dueFor(made.shop, cart.start, made.hours, cart.kind) : null,
    problem: made.problem || (isFull ? 'This shop has no free time in the next days. Try another shop.' : ''),
  }
}

/** The shop that comes and finishes first. Nothing is booked: the customer sees the shop and its terms before saying yes. */
export async function match(customerId: string, { service, ...from }: MatchQuery): Promise<Match | null> {
  const [cards, { daysAhead }] = await Promise.all([find(customerId, { ...from, service, search: '', sort: 'near', only: [] }), getSettings()])
  const isVisit = services[service].places[0] === 'home'
  const found = await Promise.all(
    cards.slice(0, 15).map(async (shop) => {
      const row = await mustSellShop(shop.id)
      if (!isVisit && (row.pickupBy === 'counter' || row.returnBy === 'counter')) return []
      const day = (await freeWindows(db, row, row.guessGrams, daysAhead)).find(({ hours }) => hours.length)
      return day ? [{ shop, start: { day: day.day, hour: day.hours[0]! } }] : []
    })
  )
  const readyAt = ({ shop, start }: Match) => windowStart(start.day, start.hour) + shop.hours * HOUR
  return found.flat().sort((a, b) => readyAt(a) - readyAt(b) || b.shop.rating - a.shop.rating || a.shop.distanceKm - b.shop.distanceKm)[0] ?? null
}

import type { FoodOrderDto, FoodState, OpeningHours, Weekday } from '@shared/contracts/food'

export const weekdays = [
  'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday',
] as const satisfies readonly Weekday[]

/** ₹120, or ₹120.50 when there are paise. */
export function rupees(paise: number) {
  const [whole = '0', part] = (Math.abs(paise) / 100).toFixed(paise % 100 ? 2 : 0).split('.')
  const grouped = whole.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,')
  return `${paise < 0 ? '−' : ''}₹${grouped}${part ? `.${part}` : ''}`
}

/** "120.50" → 12050. Undefined when it is not a price. */
export function toPaise(text: string) {
  return /^\d{1,6}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : undefined
}
export const inForm = (paise: number) => String(paise / 100)

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const shortDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** 7:05 pm */
export function showTime(iso: string) {
  const at = new Date(iso)
  return `${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${at.getHours() < 12 ? 'am' : 'pm'}`
}
/** 23 Dec, 7:05 pm */
export function showDate(iso: string) {
  const at = new Date(iso)
  return `${at.getDate()} ${months[at.getMonth()]}, ${showTime(iso)}`
}
/** "21:30" → "9:30 pm" */
export function clock12(time: string) {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
}
/** "45s", then "2m 05s". For how long an order has waited. */
export function waited(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`
}

/* ---------- Opening hours: for each day a list of times, none when closed ---------- */

export type Slot = { open: string; close: string }
export type HoursForm = Record<Weekday, Slot[]>

export const hoursToForm = (hours: OpeningHours) =>
  Object.fromEntries(weekdays.map((day) => [day, (hours[day] ?? []).map(({ open, close }) => ({ close, open }))])) as HoursForm

const time = /^([01]\d|2[0-3]):[0-5]\d$/
/** Puts the colon in while the owner types: "0930" → "09:30". */
export function maskTime(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 4)
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}:${digits.slice(2)}`
}

/** The hours for the API, or the first day with a time that cannot be used. */
export function formToHours(form: HoursForm): { hours: OpeningHours } | { wrong: Weekday } {
  const hours: OpeningHours = {}
  for (const day of weekdays) {
    const slots = form[day]
    if (slots.length > 5 || slots.some(({ open, close }) => !time.test(open) || !time.test(close) || open === close)) return { wrong: day }
    if (slots.length) hours[day] = slots.map(({ open, close }) => ({ close, open }))
  }
  return { hours }
}

/* The same hours as one line of text for each day, for the settings page. */

export type HoursText = Record<Weekday, string>

/** "09:00-15:00, 18:00-23:00". An empty day is closed. */
export const hoursToText = (hours: OpeningHours) =>
  Object.fromEntries(
    weekdays.map((day) => [day, (hours[day] ?? []).map(({ open, close }) => `${open}-${close}`).join(', ')])
  ) as HoursText

const textTime = '((?:[01]?\\d|2[0-3]):[0-5]\\d)'
const textSlot = new RegExp(`^${textTime}\\s*(?:-|–|to)\\s*${textTime}$`, 'i')

/** The hours for the API, or the first day that cannot be read. */
export function textToHours(text: HoursText): { hours: OpeningHours } | { wrong: Weekday } {
  const hours: OpeningHours = {}
  for (const day of weekdays) {
    const parts = text[day].split(',').map((part) => part.trim()).filter(Boolean)
    const slots = parts.map((part) => textSlot.exec(part))
    if (slots.length > 5 || slots.some((found) => !found)) return { wrong: day }
    if (slots.length) hours[day] = slots.map((found) => ({ close: found![2]!.padStart(5, '0'), open: found![1]!.padStart(5, '0') }))
  }
  return { hours }
}

/** One line for a list: "Always open", or "9:00 am – 10:00 pm · 6 days open". */
export function hoursSummary(hours: OpeningHours) {
  const open = weekdays.filter((day) => hours[day]?.length)
  const first = open[0] && hours[open[0]]?.[0]
  if (!first) return 'Always open'
  return `${clock12(first.open)} – ${clock12(first.close)} · ${open.length} ${open.length === 1 ? 'day' : 'days'} open`
}

/* ---------- Orders ---------- */

/** What the buttons of the kitchen say. */
export const actions: Partial<Record<FoodState, string>> = {
  confirmed: 'Accept',
  preparing: 'Start preparing',
  ready_for_pickup: 'Mark ready',
  // Only a takeaway can go there from the kitchen: the server offers it for no other order.
  delivered: 'Order delivered',
}
export const actionsFor = ({ next }: Pick<FoodOrderDto, 'next'>) =>
  (Object.keys(actions) as FoodState[]).filter((state) => next.includes(state))

const status: Record<FoodState, string> = {
  created: 'Order placed',
  confirmed: 'Accepted',
  preparing: 'Preparing',
  ready_for_pickup: 'Ready for pickup',
  reached_pickup: 'Delivery partner arrived',
  picked_up: 'Picked up',
  reached_drop: 'At the customer',
  delivered: 'Delivered',
  cancelled_by_customer: 'Cancelled by the customer',
  cancelled_by_restaurant: 'Cancelled by you',
  cancelled_by_admin: 'Cancelled by Infinity',
}
export const describe = (state: string) => status[state as FoodState] ?? state

/** What the kitchen may do after each of its own steps. Used only until the server answers. */
const kitchenNext: Partial<Record<FoodState, FoodState[]>> = {
  confirmed: ['preparing', 'ready_for_pickup', 'cancelled_by_restaurant'],
  preparing: ['ready_for_pickup', 'cancelled_by_restaurant'],
  ready_for_pickup: ['cancelled_by_restaurant'],
}
const nextOf = (to: FoodState, isTakeaway: boolean): FoodState[] =>
  isTakeaway && to === 'ready_for_pickup' ? ['delivered', 'cancelled_by_restaurant'] : (kitchenNext[to] ?? [])

/** The order as it will be once the server agrees, to show it at once. */
export function moved<T extends Pick<FoodOrderDto, 'status' | 'next' | 'events' | 'isTakeaway'>>(order: T, to: FoodState, reason: string | undefined, at: string): T {
  return { ...order, events: [...order.events, { at, reason: reason ?? null, status: to }], next: nextOf(to, order.isTakeaway), status: to }
}

type Line = FoodOrderDto['lines'][number]
export const lineTotal = (line: Line) =>
  line.quantity * (line.pricePaise + line.addons.reduce((sum, addon) => sum + addon.pricePaise * addon.quantity, 0))
export const itemCount = ({ lines }: Pick<FoodOrderDto, 'lines'>) => lines.reduce((sum, line) => sum + line.quantity, 0)
/** "2x Biryani, 1x Raita", and "+2 more" after the first `limit` dishes. */
export function itemSummary({ lines }: Pick<FoodOrderDto, 'lines'>, limit = lines.length) {
  const head = lines.slice(0, limit).map((line) => `${line.quantity}x ${line.name}`).join(', ')
  return lines.length > limit ? `${head} +${lines.length - limit} more` : head
}
/** The restaurant sees only the first name of the customer. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'Customer'

/** Why a cancelled order was cancelled, when someone said. */
export const cancelReason = ({ events }: Pick<FoodOrderDto, 'events'>) => events.at(-1)?.reason ?? ''

/** Where the pickup stands, in words the kitchen can act on. */
export function pickupLine({ status: state, driver }: Pick<FoodOrderDto, 'status' | 'driver'>) {
  if (state === 'reached_pickup') return 'The delivery partner is here. Hand over the order.'
  if (state === 'picked_up') return 'Picked up. On the way to the customer.'
  if (state === 'reached_drop') return 'The delivery partner has reached the customer.'
  return driver ? `${driver.name} is coming to pick it up.` : 'Waiting for a delivery partner to accept.'
}

/* ---------- Stages, as the kitchen sees them ---------- */

export type Stage = 'new' | 'preparing' | 'ready' | 'out' | 'delivered' | 'cancelled'

export const stages: Record<Stage, { label: string; fg: string; bg: string }> = {
  new: { label: 'New', fg: '#DC2626', bg: '#FDECEC' },
  preparing: { label: 'Preparing', fg: '#B45309', bg: '#FEF3C7' },
  ready: { label: 'Ready', fg: '#047857', bg: '#DCFCE7' },
  out: { label: 'Out for delivery', fg: '#1D4ED8', bg: '#DBEAFE' },
  delivered: { label: 'Completed', fg: '#0B5D3B', bg: '#E3F5EC' },
  cancelled: { label: 'Cancelled', fg: '#6B7280', bg: '#F1F5F9' },
}

export function stageOf(state: FoodState): Stage {
  if (state === 'created') return 'new'
  if (state === 'confirmed' || state === 'preparing') return 'preparing'
  if (state === 'ready_for_pickup' || state === 'reached_pickup') return 'ready'
  if (state === 'picked_up' || state === 'reached_drop') return 'out'
  return state === 'delivered' ? 'delivered' : 'cancelled'
}

/** The tabs of the Orders page. "Past" is everything the kitchen is done with: on the way, delivered or cancelled. */
export const orderTabs = [['new', 'New'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['past', 'Past']] as const
export type OrderTab = (typeof orderTabs)[number][0]
export function tabOf(state: FoodState): OrderTab {
  const stage = stageOf(state)
  return stage === 'new' || stage === 'preparing' || stage === 'ready' ? stage : 'past'
}

/** The steps on the page of an order. A cancelled order shows its reason instead. */
const timeline: readonly (readonly [Stage, string])[] = [
  ['new', 'Placed'], ['preparing', 'Preparing'], ['ready', 'Ready'], ['out', 'On the way'], ['delivered', 'Delivered'],
]
/** Nobody carries a takeaway, so it is never on the way. */
export const timelineOf = (isTakeaway: boolean) => (isTakeaway ? timeline.filter(([stage]) => stage !== 'out') : timeline)

/** What the restaurant is asked before it ends a takeaway, because that cannot be taken back. */
export const handOverQuestion = ({ bill, paymentStatus }: Pick<FoodOrderDto, 'bill' | 'paymentStatus'>) =>
  paymentStatus === 'paid'
    ? 'It is already paid. Has the customer taken the food?'
    : `Take ${rupees(bill.totalPaise)} in cash from the customer first. Has the customer paid and taken the food?`

/** Newest first, each order once. `fresh` wins, because it was read later. */
export function mergeOrders<T extends { id: string; createdAt: string }>(fresh: T[], older: T[]) {
  const ids = new Set(fresh.map(({ id }) => id))
  return [...fresh, ...older.filter(({ id }) => !ids.has(id))].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/* ---------- Numbers, all counted from orders the server returned ---------- */

type Sold = Pick<FoodOrderDto, 'createdAt' | 'status' | 'bill' | 'restaurantPaise'>
const isCancelled = (state: FoodState) => stageOf(state) === 'cancelled'
const earned = (order: Sold) => order.restaurantPaise ?? 0

export function startOfDay(at: Date, daysBack = 0) {
  const start = new Date(at)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - daysBack)
  return start
}

/**
 * Orders of today, by the phone's clock. Sales is the food of delivered orders,
 * and earned is what the restaurant gets for them after commission.
 */
export function today(orders: Sold[], now = new Date()) {
  const start = startOfDay(now)
  const list = orders.filter((order) => new Date(order.createdAt) >= start)
  const done = list.filter((order) => order.status === 'delivered')
  return {
    completed: done.length,
    earnedPaise: done.reduce((sum, order) => sum + earned(order), 0),
    orders: list.filter((order) => !isCancelled(order.status)).length,
    salesPaise: done.reduce((sum, order) => sum + order.bill.itemsPaise, 0),
  }
}

export type Day = { key: string; label: string; orders: number; salesPaise: number; earnedPaise: number }

/** The last `days` days, the oldest first and today last. Orders that were cancelled are not counted. */
export function byDay(orders: Sold[], days: number, now = new Date()): Day[] {
  const list: Day[] = []
  for (let back = days - 1; back >= 0; back--) {
    const start = startOfDay(now, back)
    const label = days <= 7 ? shortDays[start.getDay()]! : `${start.getDate()} ${months[start.getMonth()]}`
    list.push({ earnedPaise: 0, key: start.toDateString(), label, orders: 0, salesPaise: 0 })
  }
  const byKey = new Map(list.map((day) => [day.key, day]))
  for (const order of orders) {
    const day = byKey.get(startOfDay(new Date(order.createdAt)).toDateString())
    if (!day || isCancelled(order.status)) continue
    day.orders += 1
    if (order.status === 'delivered') {
      day.salesPaise += order.bill.itemsPaise
      day.earnedPaise += earned(order)
    }
  }
  return list
}

/** The dishes of delivered orders that sold most. */
export function topDishes(orders: Pick<FoodOrderDto, 'status' | 'lines'>[], limit = 5) {
  const dishes = new Map<string, { name: string; quantity: number; salesPaise: number }>()
  for (const order of orders) {
    if (order.status !== 'delivered') continue
    for (const line of order.lines) {
      const dish = dishes.get(line.itemId) ?? { name: line.name, quantity: 0, salesPaise: 0 }
      dish.quantity += line.quantity
      dish.salesPaise += lineTotal(line)
      dishes.set(line.itemId, dish)
    }
  }
  return [...dishes.values()].sort((a, b) => b.quantity - a.quantity || b.salesPaise - a.salesPaise).slice(0, limit)
}

/** "7 pm – 8 pm" */
const hourLabel = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'} – ${(hour + 1) % 12 || 12} ${(hour + 1) % 24 < 12 ? 'am' : 'pm'}`

/** The hours of the day with the most orders, the busiest first. */
export function busyHours(orders: Pick<FoodOrderDto, 'createdAt' | 'status'>[], limit = 3) {
  const counts = Array.from({ length: 24 }, () => 0)
  for (const order of orders) if (!isCancelled(order.status)) counts[new Date(order.createdAt).getHours()]! += 1
  return counts
    .map((count, hour) => ({ hour, label: hourLabel(hour), orders: count }))
    .filter((hour) => hour.orders > 0)
    .sort((a, b) => b.orders - a.orders || a.hour - b.hour)
    .slice(0, limit)
}

const eventAt = ({ events }: Pick<FoodOrderDto, 'events'>, state: FoodState) => events.find((event) => event.status === state)?.at

/**
 * The totals of a list of orders. A rate is null when no order can tell.
 * "Accepted" counts the orders the restaurant answered: an order the customer took back first is left out.
 */
export function summarize(orders: (Sold & Pick<FoodOrderDto, 'events'>)[]) {
  const done = orders.filter((order) => order.status === 'delivered')
  const cancelled = orders.filter((order) => isCancelled(order.status))
  const accepted = orders.filter((order) => eventAt(order, 'confirmed')).length
  const refused = cancelled.filter((order) => !eventAt(order, 'confirmed') && order.status !== 'cancelled_by_customer').length
  const prepTimes = orders.flatMap((order) => {
    const from = eventAt(order, 'confirmed')
    const to = eventAt(order, 'ready_for_pickup')
    return from && to ? [(Date.parse(to) - Date.parse(from)) / 60_000] : []
  })
  const salesPaise = done.reduce((sum, order) => sum + order.bill.itemsPaise, 0)
  return {
    acceptRate: accepted + refused ? Math.round((accepted / (accepted + refused)) * 100) : null,
    averagePaise: done.length ? Math.round(salesPaise / done.length) : 0,
    cancelRate: orders.length ? Math.round((cancelled.length / orders.length) * 100) : null,
    cancelled: cancelled.length,
    cancelledByCustomer: cancelled.filter((order) => order.status === 'cancelled_by_customer').length,
    cancelledByYou: cancelled.filter((order) => order.status === 'cancelled_by_restaurant').length,
    delivered: done.length,
    earnedPaise: done.reduce((sum, order) => sum + earned(order), 0),
    prepMinutes: prepTimes.length ? Math.max(1, Math.round(prepTimes.reduce((sum, minutes) => sum + minutes, 0) / prepTimes.length)) : null,
    received: orders.length,
    salesPaise,
  }
}

/** How customers paid, the most used way first. */
export function payments(orders: Pick<FoodOrderDto, 'paymentMethod' | 'status'>[]) {
  const counted = orders.filter((order) => !isCancelled(order.status))
  const counts = new Map<string, number>()
  for (const { paymentMethod } of counted) counts.set(paymentMethod, (counts.get(paymentMethod) ?? 0) + 1)
  return [...counts]
    .map(([method, count]) => ({ method, orders: count, percent: Math.round((count / counted.length) * 100) }))
    .sort((a, b) => b.orders - a.orders)
}

/** How many reviews gave 5, 4, 3, 2 and 1 stars, in that order. */
export const starCounts = (reviews: { rating: number }[]) =>
  [5, 4, 3, 2, 1].map((stars) => ({ count: reviews.filter(({ rating }) => rating === stars).length, stars }))

/** The orders placed in the last `days` days, today included. */
export function inLastDays<T extends { createdAt: string }>(orders: T[], days: number, now = new Date()) {
  const since = startOfDay(now, days - 1).toISOString()
  return orders.filter((order) => order.createdAt >= since)
}

/* ---------- Opening hours and closed days, in the form ---------- */

/** A slot that ends at or before it starts runs past midnight. */
export const isOvernight = ({ open, close }: Slot) => time.test(open) && time.test(close) && close <= open

/** The times of one day on every day. */
export const copyDay = (form: HoursForm, from: Weekday) =>
  Object.fromEntries(weekdays.map((day) => [day, form[from].map((slot) => ({ ...slot }))])) as HoursForm

/** What a day gets when it is switched to open: the times of the last open day before it, or 9 am to 10 pm. */
export function firstSlots(form: HoursForm, day: Weekday): Slot[] {
  const before = weekdays.slice(0, weekdays.indexOf(day)).reverse().find((other) => form[other].length)
  return before ? form[before].map((slot) => ({ ...slot })) : [{ close: '22:00', open: '09:00' }]
}

/** Puts the dashes in while the owner types: "20261231" → "2026-12-31". */
export function maskDate(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-')
}

/** "2026-12-31" for a day of the phone's calendar. */
export const dayKey = (at: Date) =>
  `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`

/** The day a "2026-12-31" names, or undefined when there is no such day. */
export function readDay(text: string) {
  const [year = 0, month = 0, day = 0] = /^\d{4}-\d{2}-\d{2}$/.test(text) ? text.split('-').map(Number) : []
  const at = new Date(year, month - 1, day)
  return year && dayKey(at) === text ? at : undefined
}

/** "Thu, 31 Dec 2026" */
export function showDay(text: string) {
  const at = readDay(text)
  return at ? `${shortDays[at.getDay()]}, ${at.getDate()} ${months[at.getMonth()]} ${at.getFullYear()}` : text
}

/* ---------- Menu ---------- */

/** "12" → 12. Undefined when it is not a whole number from `min` to `max`. */
export function toCount(text: string, min = 0, max = 999) {
  const value = /^\d{1,4}$/.test(text.trim()) ? Number(text) : NaN
  return value >= min && value <= max ? value : undefined
}

/** The list with `value` added, or taken out when it was in. */
export const flip = <T,>(list: readonly T[], value: T) => (list.includes(value) ? list.filter((each) => each !== value) : [...list, value])

type Priced = { pricePaise: number; mrpPaise: number; variants: { pricePaise: number }[] }

/** "₹120", or "From ₹90" for a dish sold in sizes. */
export const priceOf = ({ pricePaise, variants }: Pick<Priced, 'pricePaise' | 'variants'>) =>
  variants.length ? `From ${rupees(Math.min(...variants.map((size) => size.pricePaise)))}` : rupees(pricePaise)

/** 20 for a dish at ₹80 that was ₹100. 0 when there is no discount. */
export const percentOff = ({ pricePaise, mrpPaise }: Pick<Priced, 'pricePaise' | 'mrpPaise'>) =>
  mrpPaise > pricePaise ? Math.round((1 - pricePaise / mrpPaise) * 100) : 0

export type Approval = { label: string; tone: 'warning' | 'danger' }

/** What an admin still has to answer, or has refused, about a dish or an add-on. Undefined when all is approved. */
export function approvalOf({ approvalStatus, rejectionReason, pendingEdit }: { approvalStatus: string; rejectionReason: string; pendingEdit: unknown }): Approval | undefined {
  if (approvalStatus === 'pending') return { label: 'Waiting for approval', tone: 'warning' }
  if (approvalStatus === 'rejected') return { label: `Rejected: ${rejectionReason || 'no reason was given'}`, tone: 'danger' }
  if (pendingEdit) return { label: 'Your change is waiting for approval', tone: 'warning' }
  return rejectionReason ? { label: `Your change was rejected: ${rejectionReason}`, tone: 'danger' } : undefined
}

export const menuFilters = [['all', 'All'], ['in', 'In stock'], ['out', 'Out of stock'], ['veg', 'Veg'], ['non_veg', 'Non-veg'], ['waiting', 'Waiting for approval']] as const
export type MenuFilter = (typeof menuFilters)[number][0]

type Listed = { name: string; description: string; foodType: string; isAvailable: boolean; approvalStatus: string; rejectionReason: string; pendingEdit: unknown }

/** Whether a dish belongs under a filter chip. "Waiting" is everything an admin has not approved. */
export function inFilter(item: Listed, filter: MenuFilter) {
  if (filter === 'in') return item.isAvailable
  if (filter === 'out') return !item.isAvailable
  if (filter === 'veg') return item.foodType === 'veg'
  if (filter === 'non_veg') return item.foodType !== 'veg'
  return filter === 'all' || approvalOf(item) !== undefined
}

/** Every word of the search must be in the name or the description. */
export function matches(item: Pick<Listed, 'name' | 'description'>, query: string) {
  const text = `${item.name} ${item.description}`.toLowerCase()
  return query.toLowerCase().split(/\s+/).every((word) => text.includes(word))
}

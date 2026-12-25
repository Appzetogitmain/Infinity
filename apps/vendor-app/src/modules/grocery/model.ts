import type { GroceryOrderDto, GroceryState, PackDto, ProductDto } from '@shared/contracts/grocery'
import type { StoreChoice } from '@shared/contracts/grocery/partner'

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

/** "12" → 12, "" → null (not counted). Undefined when it is not a count. */
export function toStock(text: string) {
  const clean = text.trim()
  if (clean === '') return null
  return /^\d{1,6}$/.test(clean) && Number(clean) <= 100_000 ? Number(clean) : undefined
}

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** 23 Dec, 7:05 pm */
export function showDate(iso: string) {
  const at = new Date(iso)
  const time = `${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${at.getHours() < 12 ? 'am' : 'pm'}`
  return `${at.getDate()} ${months[at.getMonth()]}, ${time}`
}

/** "Just now", "12 min ago", and the date once it is over an hour. */
export function ago(iso: string, now = Date.now()) {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60_000)
  if (minutes < 1) return 'Just now'
  return minutes < 60 ? `${minutes} min ago` : showDate(iso)
}

/** "09:00 to 22:00". Both empty is always open. */
export const showHours = (openTime: string, closeTime: string) => (openTime && closeTime ? `${openTime} to ${closeTime}` : 'Always open')

/** "9:5" → "09:05". Empty stays empty. Undefined when it is not a time. */
export function toTime(text: string) {
  const clean = text.trim()
  if (clean === '') return ''
  const found = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(clean)
  return found ? `${found[1]!.padStart(2, '0')}:${found[2]}` : undefined
}

/* ---------- Orders ---------- */

/** The tabs of the Orders page. */
export type Stage = 'new' | 'packing' | 'ready' | 'out' | 'past'
export const stages = [['new', 'New'], ['packing', 'Packing'], ['ready', 'Ready'], ['out', 'On the way'], ['past', 'Past']] as const

export function stageOf(state: GroceryState): Stage {
  if (state === 'created') return 'new'
  if (state === 'confirmed' || state === 'preparing') return 'packing'
  if (state === 'ready_for_pickup' || state === 'reached_pickup') return 'ready'
  return state === 'picked_up' || state === 'reached_drop' ? 'out' : 'past'
}

const labels: Record<GroceryState, { label: string; fg: string; bg: string }> = {
  created: { label: 'New order', fg: '#DC2626', bg: '#FDECEC' },
  confirmed: { label: 'Accepted', fg: '#B45309', bg: '#FEF3C7' },
  preparing: { label: 'Packing', fg: '#B45309', bg: '#FEF3C7' },
  ready_for_pickup: { label: 'Packed', fg: '#047857', bg: '#DCFCE7' },
  reached_pickup: { label: 'Packed', fg: '#047857', bg: '#DCFCE7' },
  picked_up: { label: 'Out for delivery', fg: '#1D4ED8', bg: '#DBEAFE' },
  reached_drop: { label: 'At the customer', fg: '#1D4ED8', bg: '#DBEAFE' },
  delivered: { label: 'Delivered', fg: '#0B5D3B', bg: '#E3F5EC' },
  cancelled_by_customer: { label: 'Cancelled by the customer', fg: '#6B7280', bg: '#F1F5F9' },
  cancelled_by_restaurant: { label: 'Cancelled by you', fg: '#6B7280', bg: '#F1F5F9' },
  cancelled_by_admin: { label: 'Cancelled by Infinity', fg: '#6B7280', bg: '#F1F5F9' },
}
export const describe = (state: GroceryState) => labels[state]

/** What the store's buttons say, in the order an order moves. */
export const actions = {
  confirmed: 'Accept order',
  preparing: 'Start packing',
  ready_for_pickup: 'Mark packed',
  picked_up: 'Out for delivery',
  delivered: 'Mark delivered',
} as const satisfies Partial<Record<StoreChoice, string>>
export type Step = keyof typeof actions
const steps = Object.keys(actions) as Step[]

/** The steps the store can take now. The first one is the usual next step. */
export const stepsFor = ({ next }: Pick<GroceryOrderDto, 'next'>) => steps.filter((step) => next.includes(step))

/**
 * What the store may choose once an order has this status. Only used to show a change before the server answers:
 * the server's own list replaces it. With a delivery partner on the order, the store no longer sends it out itself.
 */
export function nextAfter(state: GroceryState, hasRider = false): GroceryState[] {
  if (state === 'created') return ['confirmed', 'cancelled_by_restaurant']
  if (state === 'confirmed') return ['preparing', 'ready_for_pickup', 'cancelled_by_restaurant']
  if (state === 'preparing') return ['ready_for_pickup', 'cancelled_by_restaurant']
  if (state === 'ready_for_pickup' || state === 'reached_pickup') return hasRider ? ['cancelled_by_restaurant'] : ['picked_up', 'cancelled_by_restaurant']
  return !hasRider && (state === 'picked_up' || state === 'reached_drop') ? ['delivered'] : []
}

/** Where the order stands with the delivery partner who took it. */
export function riderLine(state: GroceryState) {
  if (state === 'reached_pickup') return 'The delivery partner is here. Hand over the order.'
  if (state === 'picked_up') return 'Picked up. On the way to the customer.'
  if (state === 'reached_drop') return 'At the customer.'
  return 'Coming to pick it up.'
}

export const unitsIn = ({ lines }: Pick<GroceryOrderDto, 'lines'>) => lines.reduce((sum, line) => sum + line.quantity, 0)

/** The steps of the page of one order, with the time each was reached. */
export function timeline({ status, events }: Pick<GroceryOrderDto, 'status' | 'events'>) {
  const at = (...states: GroceryState[]) => events.find((event) => states.includes(event.status as GroceryState))?.at
  const rows = [
    { label: 'Order placed', at: at('created') },
    { label: 'Accepted', at: at('confirmed') },
    { label: 'Packed', at: at('ready_for_pickup', 'reached_pickup') },
    { label: 'Out for delivery', at: at('picked_up', 'reached_drop') },
    { label: 'Delivered', at: at('delivered') },
  ]
  if (!status.startsWith('cancelled')) return rows
  // A cancelled order shows how far it came, and then the end.
  return [...rows.filter((row) => row.at), { label: labels[status].label, at: events.at(-1)?.at }]
}

/* ---------- Stock ---------- */

export type Stock = 'in' | 'low' | 'out' | 'free'
export const stockLabels: Record<Stock, string> = { in: 'In stock', low: 'Low stock', out: 'Out of stock', free: 'Not counted' }

/** `low` is the count from which a pack is low on stock. */
export function stockOf({ stock }: Pick<PackDto, 'stock'>, low: number): Stock {
  if (stock === null) return 'free'
  if (stock === 0) return 'out'
  return stock <= low ? 'low' : 'in'
}

/** A product is as short as its shortest pack. */
export function productStock({ packs }: Pick<ProductDto, 'packs'>, low: number): Stock {
  const all = packs.map((pack) => stockOf(pack, low))
  return (['out', 'low', 'in'] as const).find((stock) => all.includes(stock)) ?? 'free'
}

/** "₹40", or "From ₹40" when the packs cost differently. */
export function priceOf({ packs }: Pick<ProductDto, 'packs'>) {
  const prices = packs.map((pack) => pack.pricePaise)
  const least = Math.min(...prices)
  return prices.some((price) => price !== least) ? `From ${rupees(least)}` : rupees(least)
}

/** How much less than the MRP, in whole percent. 0 when there is no MRP to show. */
export const percentOff = ({ pricePaise, mrpPaise }: Pick<PackDto, 'pricePaise' | 'mrpPaise'>) =>
  mrpPaise > pricePaise ? Math.round(((mrpPaise - pricePaise) / mrpPaise) * 100) : 0

/* ---------- Insights and earnings ---------- */

const DAY = 24 * 60 * 60_000
/** India is 5:30 ahead of UTC all year. */
const INDIA = 5.5 * 60 * 60_000

/** The day in India at a moment, such as 2026-12-24. The server counts its days the same way. */
export const dayInIndia = (at: number) => new Date(at + INDIA).toISOString().slice(0, 10)

export const periods = [['today', 'Today'], ['week', '7 days'], ['month', '30 days']] as const
export type Period = (typeof periods)[number][0]
const periodDays: Record<Period, number> = { today: 1, week: 7, month: 30 }

/** The first and the last day of a period that ends today, both counted in. */
export const rangeOf = (period: Period, now = Date.now()) => ({ from: dayInIndia(now - (periodDays[period] - 1) * DAY), to: dayInIndia(now) })

/** "2026-12-24" → "24 Dec" */
export function showDay(day: string) {
  const [, month, date] = day.split('-')
  return `${Number(date)} ${months[Number(month) - 1]}`
}

/** 24 Dec 2026, on the phone's own clock. */
export function showDateOnly(iso: string) {
  const at = new Date(iso)
  return `${at.getDate()} ${months[at.getMonth()]} ${at.getFullYear()}`
}

/** How much of `whole` is `part`, from 0 to 100. */
export const percentOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

/** "12 orders", "1 order" */
export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`

/* ---------- Reviews ---------- */

/** A seller sees who wrote a review by first name only. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] || 'Customer'

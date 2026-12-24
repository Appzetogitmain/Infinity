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
/** 23 Dec, 7:05 pm */
export function showDate(iso: string) {
  const at = new Date(iso)
  const time = `${at.getHours() % 12 || 12}:${String(at.getMinutes()).padStart(2, '0')} ${at.getHours() < 12 ? 'am' : 'pm'}`
  return `${at.getDate()} ${months[at.getMonth()]}, ${time}`
}

/* ---------- Opening hours, one line of text for each day ---------- */

export type HoursText = Record<Weekday, string>

/** "09:00-15:00, 18:00-23:00". An empty day is closed. */
export const hoursToText = (hours: OpeningHours) =>
  Object.fromEntries(
    weekdays.map((day) => [day, (hours[day] ?? []).map(({ open, close }) => `${open}-${close}`).join(', ')])
  ) as HoursText

const time = '((?:[01]?\\d|2[0-3]):[0-5]\\d)'
const slot = new RegExp(`^${time}\\s*(?:-|–|to)\\s*${time}$`, 'i')

/** The hours for the API, or the first day that cannot be read. */
export function textToHours(text: HoursText): { hours: OpeningHours } | { wrong: string } {
  const hours: OpeningHours = {}
  for (const day of weekdays) {
    const parts = text[day].split(',').map((part) => part.trim()).filter(Boolean)
    const slots = parts.map((part) => slot.exec(part))
    if (slots.length > 5 || slots.some((found) => !found)) return { wrong: day }
    if (slots.length) hours[day] = slots.map((found) => ({ close: found![2]!.padStart(5, '0'), open: found![1]!.padStart(5, '0') }))
  }
  return { hours }
}

/* ---------- Orders ---------- */

/** What the buttons of the kitchen say. */
export const actions: Partial<Record<FoodState, string>> = {
  confirmed: 'Accept the order',
  preparing: 'Start cooking',
  ready_for_pickup: 'Food is ready',
}
export const actionsFor = ({ next }: Pick<FoodOrderDto, 'next'>) =>
  (Object.keys(actions) as FoodState[]).filter((state) => next.includes(state))

const status: Record<FoodState, string> = {
  created: 'New order',
  confirmed: 'Accepted',
  preparing: 'Cooking',
  ready_for_pickup: 'Ready for pickup',
  reached_pickup: 'Driver is here',
  picked_up: 'Picked up',
  reached_drop: 'At the customer',
  delivered: 'Delivered',
  cancelled_by_customer: 'Cancelled by the customer',
  cancelled_by_restaurant: 'Cancelled by you',
  cancelled_by_admin: 'Cancelled by Infinity',
}
export const describe = (state: FoodState) => status[state]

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

/** Orders and food sales of today, by the phone's clock. */
export function today(orders: Pick<FoodOrderDto, 'createdAt' | 'status' | 'bill' | 'restaurantPaise'>[], now = new Date()) {
  const start = new Date(now)
  start.setHours(0, 0, 0, 0)
  const list = orders.filter((order) => new Date(order.createdAt) >= start)
  const done = list.filter((order) => order.status === 'delivered')
  return {
    completed: done.length,
    orders: list.filter((order) => stageOf(order.status) !== 'cancelled').length,
    salesPaise: done.reduce((sum, order) => sum + (order.restaurantPaise ?? order.bill.itemsPaise), 0),
  }
}

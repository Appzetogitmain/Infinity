import type { DiningDto, TableBookingDto } from '@shared/contracts/food/dining'
import { clock12, inForm, showTime, toPaise } from '../model.ts'

/* ---------- Bookings ---------- */

export const tableTabs = [['today', 'Today'], ['upcoming', 'Upcoming'], ['history', 'History']] as const
export type TableTab = (typeof tableTabs)[number][0]
type State = Pick<TableBookingDto, 'status' | 'payment'>

/** The visit or its payment is still to come. */
const isOpen = ({ status, payment }: State) => status === 'confirmed' || (status === 'billed' && payment === 'due')
export function tableTab(booking: State & Pick<TableBookingDto, 'startsAt'>, now: number): TableTab {
  const days = daysAway(booking.startsAt, now)
  return !isOpen(booking) || days < 0 ? 'history' : days === 0 ? 'today' : 'upcoming'
}

const words = {
  confirmed: ['Table confirmed', 'info'],
  billed: ['Bill sent', 'warning'],
  cancelled_by_customer: ['Cancelled by the customer', 'neutral'],
  cancelled_by_restaurant: ['Cancelled by you', 'neutral'],
  no_show: ['Did not come', 'neutral'],
} as const satisfies Record<TableBookingDto['status'], readonly [string, string]>
export const tableState = ({ status, payment }: State) => (payment === 'paid' ? (['Paid', 'info'] as const) : words[status])

/** The next guests stand on top. History starts with the latest. */
export function tablesIn(tab: TableTab, bookings: readonly TableBookingDto[], now: number) {
  const rows = bookings.filter((booking) => tableTab(booking, now) === tab).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  return tab === 'history' ? rows.reverse() : rows
}

const DAY = 86_400_000
const midnight = (time: number) => new Date(time).setHours(0, 0, 0, 0)
const daysAway = (iso: string, now: number) => Math.round((midnight(Date.parse(iso)) - midnight(now)) / DAY)
/** "Today", "Tomorrow", or "Wed, 30 Dec". */
export function dayName(iso: string, now: number) {
  const days = daysAway(iso, now)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  return new Date(iso).toDateString().replace(/^(\w+) (\w+) 0?(\d+) .*$/, '$1, $3 $2')
}
export const tableTime = (iso: string, now: number) => `${dayName(iso, now)}, ${showTime(iso)}`
/** The server takes a bill from the day of the table on. */
export const canBill = (iso: string, now: number) => midnight(Date.parse(iso)) <= midnight(now)

/** One dish of the bill, as it is typed. */
export type BillRow = { name: string; price: string }
export const emptyRow: BillRow = { name: '', price: '' }
/** The rows a bill opens with. A bill from before the dishes were written down has only its sum. */
export const rowsOf = (bill: TableBookingDto['bill']): BillRow[] =>
  !bill ? [emptyRow] : bill.items.length ? bill.items.map(({ name, pricePaise }) => ({ name, price: inForm(pricePaise) })) : [{ name: 'Food and drinks', price: inForm(bill.foodPaise) }]
/** What the server gets and the sums it makes. Empty rows do not count; a half-filled one stops the bill. */
export function billFrom(rows: readonly BillRow[], gstBps: number) {
  const filled = rows.filter(({ name, price }) => name.trim() || price.trim())
  const items = filled.map(({ name, price }) => ({ name: name.trim(), pricePaise: toPaise(price) ?? 0 }))
  const foodPaise = items.reduce((sum, { pricePaise }) => sum + pricePaise, 0)
  const gstPaise = Math.round((foodPaise * gstBps) / 10_000)
  return { foodPaise, gstPaise, isReady: foodPaise >= 100 && items.every(({ name, pricePaise }) => name && pricePaise > 0), items, totalPaise: foodPaise + gstPaise }
}

/* ---------- Before the approval ---------- */

/** What the locked tab says. No button while the request waits. */
export const lockText = ({ access, rejectReason }: Pick<DiningDto, 'access' | 'rejectReason'>) =>
  access === 'requested'
    ? { button: '', text: 'We are checking your request. This page opens by itself as soon as it is approved.', title: 'Request sent' }
    : access === 'rejected'
      ? { button: 'Request again', text: rejectReason, title: 'Your request was not approved' }
      : { button: 'Request for dining', text: 'Let customers book a table at your restaurant and pay the bill in the app. Send a request, and we will open it for you.', title: 'Dining is locked' }

/* ---------- Choosing a time ---------- */

export type TimeParts = { hour: string; minute: string; half: 'am' | 'pm' }
const same = (text: string) => [text, text] as const
export const hours12 = ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'].map(same)
/** Every quarter, and the minute that was saved before when it is another one. */
export const minutesFor = (value: string) => [...new Set(['00', '15', '30', '45', value.slice(3) || '00'])].sort().map(same)
/** "23:30" is 11, 30 and pm. */
export function timeParts(value: string): TimeParts {
  const hour = Number(value.slice(0, 2))
  return { half: hour < 12 ? 'am' : 'pm', hour: String(hour % 12 || 12), minute: value.slice(3) }
}
export const timeOf = ({ hour, minute, half }: TimeParts) => `${String((Number(hour) % 12) + (half === 'pm' ? 12 : 0)).padStart(2, '0')}:${minute}`

/** The times customers can book with these timings. */
export const bookable = (openTime: string, closeTime: string) =>
  openTime && closeTime ? `Customers can book from ${clock12(openTime)} to ${clock12(closeTime)}.` : ''
/** Noon and midnight are easy to mix up on the clock. */
export const mixUp = (openTime: string, closeTime: string) =>
  closeTime === '12:00' ? 'You close at 12:00 pm, which is noon. For midnight choose 12:00 am.' : openTime === '00:00' ? 'You open at 12:00 am, which is midnight. For noon choose 12:00 pm.' : ''

/* ---------- What customers see ---------- */

/** What is still empty of the things a table cannot be booked without. */
export const missing = ({ openTime, closeTime, seats }: DiningDto) =>
  [!(openTime && closeTime) && 'timings', !seats && 'seats'].filter((part) => part !== false)

const count = (n: number, one: string, more: string) => (n ? `${n} ${n === 1 ? one : more}` : `No ${more} yet`)
/** The line under each entry of the sidebar. */
export const summaries = (dining: DiningDto) => ({
  basics: missing(dining).length
    ? `Still to fill in: ${missing(dining).join(', ')}`
    : `${clock12(dining.openTime)} – ${clock12(dining.closeTime)} · ${dining.seats} seats`,
  photos: count((dining.coverImage ? 1 : 0) + dining.placePhotos.length, 'photo', 'photos'),
  menu: count(dining.menuPhotos.length, 'page', 'pages'),
  facilities: count(dining.amenities.length, 'facility', 'facilities'),
  about: dining.about || 'Nothing written yet',
})
export type Section = keyof ReturnType<typeof summaries>

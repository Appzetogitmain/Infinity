import type { DiningPlaceDto, TableBookingDto } from '@shared/contracts/food/dining'

/** The words and the rules of a booked table. No screens here. */

type State = Pick<TableBookingDto, 'status' | 'payment'>
/** The restaurant has sent the bill and nobody has paid it. */
export const isDue = ({ status, payment }: State) => status === 'billed' && payment === 'due'
/** There is still something to come: the visit or the bill. */
export const isOpenTable = (booking: State) => booking.status === 'confirmed' || isDue(booking)

const words = {
  confirmed: ['Confirmed', 'Your table is confirmed', 'live'],
  billed: ['Bill ready', 'Your bill is ready', 'live'],
  cancelled_by_customer: ['Cancelled', 'You cancelled this booking', 'off'],
  cancelled_by_restaurant: ['Cancelled', 'The restaurant cancelled this booking', 'off'],
  no_show: ['Not visited', 'This table was not used', 'off'],
} as const satisfies Record<TableBookingDto['status'], readonly [string, string, 'live' | 'off']>
/** A short label, a sentence, and the colour of both. */
export const tableWords = ({ status, payment }: State) =>
  status === 'billed' && payment === 'paid' ? (['Paid', 'Paid. Thank you for the visit', 'done'] as const) : words[status]

export const paidWords = { '': 'Paid', cash: 'Paid at the restaurant', online: 'Paid online', wallet: 'Paid from the wallet' } as const satisfies Record<TableBookingDto['paymentMethod'], string>

/** What is missing in the wallet for a bill. Money can be added from ₹10 up. */
export const toAdd = (totalPaise: number, balancePaise: number) => (balancePaise >= totalPaise ? 0 : Math.max(totalPaise - balancePaise, 1_000))

export const guestsOf = (count: number) => `${count} ${count === 1 ? 'guest' : 'guests'}`

/* ---------- Finding a place ---------- */

/** The places whose name, area, city or food has these words. */
export const findPlaces = (places: DiningPlaceDto[], words: string) =>
  places.filter(({ restaurant: { name, area, city, cuisines } }) => [name, area, city, ...cuisines].join(' ').toLowerCase().includes(words.trim().toLowerCase()))
/**
 * The places most guests rated after a visit, the better rated first when it is equal.
 * ponytail: ratings of all time stand for "trending"; count the bookings of the last weeks on the server when there are many places.
 */
export const trending = (places: DiningPlaceDto[], most = 6) =>
  [...places].sort((a, b) => b.dining.ratingCount - a.dining.ratingCount || b.dining.rating - a.dining.rating).slice(0, most)

/* ---------- Choosing a time ---------- */

export const DAYS = 7
export const nextDays = (now: Date) => Array.from({ length: DAYS }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i))
/** "2026-12-28", the date as the calendar on the phone shows it. */
export const dateOf = (day: Date) =>
  [day.getFullYear(), day.getMonth() + 1, day.getDate()].map((part) => String(part).padStart(2, '0')).join('-')

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
const timeOf = (minutes: number) => [Math.floor(minutes / 60) % 24, minutes % 60].map((part) => String(part).padStart(2, '0')).join(':')
/** Every half hour from the opening up to the closing, for a phone without a clock to open. */
export function halfHours({ openTime, closeTime }: { openTime: string; closeTime: string }) {
  const open = minutesOf(openTime)
  const close = minutesOf(closeTime) + (minutesOf(closeTime) <= open ? 24 * 60 : 0)
  return Array.from({ length: Math.ceil((close - open) / 30) }, (_, i) => timeOf(open + i * 30))
}
/** Where the hands of the clock stand at first: the next full hour that is at least an hour away. */
export const soon = (now: Date) => timeOf(((now.getHours() + 2) % 24) * 60)

/** "21:30" → "9:30 PM" */
export function clock12(time: string) {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`
}

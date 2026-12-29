import type {
  AppointmentDto, AppointmentItemDto, BeautyState, ChairDto, OwnedStaffDto, SaleDto, SaleState, ServiceCategory, ServiceDto, StaffLevel, VisitItem,
} from '@shared/contracts/beauty'
import type { WeekHours, Weekday } from '@shared/contracts/booking'

/** Words, prices, dates and forms of the salon. No screens and no requests here. */

/* ---------- Money ---------- */

export const rupees = (paise: number) =>
  `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: paise % 100 ? 2 : 0,
  })}`

/** Whole paise from what was typed, or undefined when it is not a price. */
export function toPaise(text: string) {
  const clean = text.trim()
  return /^\d{1,6}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : undefined
}
export const inForm = (paise: number) => String(paise / 100)

/* ---------- Dates, always Indian time ---------- */

const MINUTE = 60_000
const DAY = 86_400_000
const IST = 330 * MINUTE
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const shortDays = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')

/** The date of a moment, as "2026-12-31". */
export const dateOf = (at: number | string) => new Date(new Date(at).getTime() + IST).toISOString().slice(0, 10)
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)

export function showDay(date: string, today: string) {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  if (date === addDays(today, -1)) return 'Yesterday'
  const day = new Date(`${date}T00:00:00Z`)
  // Far ahead the year is not clear by itself.
  const year = date > addDays(today, 300) ? ` ${day.getUTCFullYear()}` : ''
  return `${shortDays[day.getUTCDay()]}, ${day.getUTCDate()} ${months[day.getUTCMonth()]}${year}`
}
/** The week of a day, from Monday on. */
export function weekOf(date: string) {
  const monday = addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => {
    const day = new Date(`${addDays(monday, i)}T00:00:00Z`)
    return { date: addDays(monday, i), name: shortDays[day.getUTCDay()]!, number: day.getUTCDate() }
  })
}
export function showTime(iso: string) {
  const at = new Date(new Date(iso).getTime() + IST)
  const hour = at.getUTCHours()
  return `${hour % 12 || 12}:${String(at.getUTCMinutes()).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
}

/* ---------- Words ---------- */

export const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const satisfies readonly Weekday[]
export const categoryNames: Record<ServiceCategory, string> = {
  bridal: 'Bridal', grooming: 'Grooming', hair: 'Hair', hair_treatment: 'Hair treatment', laser: 'Laser', makeup: 'Makeup', nails: 'Nails', skin: 'Skin', spa: 'Spa',
}
export const servesNames = { all: 'Everyone', men: 'Men', women: 'Women' } as const
export const levelNames: Record<StaffLevel, string> = { expert: 'Expert', junior: 'Junior', senior: 'Senior' }

export const statusNames: Record<BeautyState, string> = {
  awaiting_payment: 'Waiting for payment',
  cancelled: 'Cancelled',
  checked_in: 'Arrived',
  completed: 'Completed',
  confirmed: 'Confirmed',
  declined: 'Declined',
  expired: 'Not paid in time',
  in_service: 'In service',
  no_show: 'Did not come',
  on_the_way: 'On the way',
  requested: 'New request',
  rescheduled: 'New time asked',
}
export function statusTone(status: BeautyState) {
  if (status === 'completed' || status === 'confirmed') return 'success' as const
  if (status === 'requested' || status === 'rescheduled' || status === 'awaiting_payment') return 'warning' as const
  if (status === 'checked_in' || status === 'in_service' || status === 'on_the_way') return 'info' as const
  return 'danger' as const
}

/* ---------- Visits ---------- */

/** The salon has to answer this one. */
export const isWaiting = ({ status, movedBy }: Pick<AppointmentDto, 'status' | 'movedBy'>) =>
  status === 'requested' || (status === 'rescheduled' && movedBy === 'customer')
const inHouse: readonly BeautyState[] = ['on_the_way', 'checked_in', 'in_service']
/** The salon is busy with this one. */
export const isInHouse = ({ status }: Pick<AppointmentDto, 'status'>) => inHouse.includes(status)
/** Who is here now, or else who comes next. */
export function nextUp<T extends Pick<AppointmentDto, 'status' | 'startAt' | 'endAt'>>(visits: readonly T[], now: number) {
  const sorted = [...visits].sort((a, b) => a.startAt.localeCompare(b.startAt))
  return sorted.find(isInHouse) ?? sorted.find(({ status, endAt }) => status === 'confirmed' && Date.parse(endAt) > now)
}
export const visitSteps = ['Booked', 'Arrived', 'In service', 'Paid'] as const
/** How many of `visitSteps` are done. Undefined for a visit that will not happen. */
export function stepOf(status: BeautyState) {
  if (['cancelled', 'declined', 'expired', 'no_show'].includes(status)) return undefined
  return status === 'completed' ? 4 : status === 'in_service' ? 3 : status === 'checked_in' ? 2 : status === 'confirmed' || status === 'on_the_way' ? 1 : 0
}
/** Belongs to the bill. */
export const isLive = ({ state }: Pick<AppointmentItemDto, 'state'>) => state !== 'proposed' && state !== 'refused'
/** Every service is finished, so the bill can be closed. */
export const canBill = ({ status, items }: Pick<AppointmentDto, 'status' | 'items'>) =>
  status === 'in_service' && items.filter(isLive).every(({ state }) => state === 'done') && !items.some(({ state }) => state === 'proposed')

export const canPropose = (status: BeautyState) => status === 'confirmed' || status === 'checked_in' || status === 'in_service'

/** Tells a new time of the same visit apart from the first one: it is a new question. */
export const askKey = ({ id, startAt }: Pick<AppointmentDto, 'id' | 'startAt'>) => `${id}-${startAt}`
/** How long the salon still has: "4:05" in the last hour, "2 h 10 min" before. Empty when the time is over. */
export function timeLeft(until: string, now: number) {
  const seconds = Math.floor((Date.parse(until) - now) / 1000)
  if (seconds <= 0) return ''
  if (seconds < 3600) return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return `${Math.floor(seconds / 3600)} h ${Math.floor((seconds % 3600) / 60)} min`
}
/** The step that says no: a request is declined, a visit that was agreed before is cancelled. */
export const refusal = (status: BeautyState) => (status === 'requested' ? ('declined' as const) : ('cancelled' as const))
export function greeting(now: number) {
  const hour = new Date(now + IST).getUTCHours()
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

/* ---------- Packages, products and courses ---------- */

export const saleNames: Record<SaleState, string> = {
  active: 'Active',
  awaiting_payment: 'Waiting for payment',
  cancelled: 'Cancelled',
  completed: 'Completed',
  enrolled: 'Seat booked',
  expired: 'Not paid in time',
  placed: 'To pack',
  ready: 'Ready',
  reached_pickup: 'Partner is here',
  picked_up: 'On the way',
  reached_drop: 'At the customer',
}
/** The order has left the salon, so the salon can no longer cancel it. */
export const isOut = ({ status }: Pick<SaleDto, 'status'>) => status === 'picked_up' || status === 'reached_drop'
export function saleTone(status: SaleState) {
  if (status === 'cancelled' || status === 'expired') return 'danger' as const
  if (status === 'placed' || status === 'awaiting_payment') return 'warning' as const
  return status === 'completed' ? ('success' as const) : ('info' as const)
}
export const isSaleOpen = ({ status }: Pick<SaleDto, 'status'>) => !['completed', 'cancelled', 'expired'].includes(status)
/** One booking or one order in the list of everything. */
export type Work<V = AppointmentDto, S = SaleDto> = { visit: V; sale?: undefined } | { sale: S; visit?: undefined }
export type Part = 'all' | 'visits' | 'products' | 'others'
type Made = { createdAt: string }
/** Bookings and orders together, the one made last on top. */
export function mixed<V extends Made, S extends Made>(visits: readonly V[], sales: readonly S[]): Work<V, S>[] {
  const made = (work: Work<V, S>) => Date.parse((work.visit ?? work.sale)!.createdAt)
  return [...visits.map((visit) => ({ visit })), ...sales.map((sale) => ({ sale }))].sort((a, b) => made(b) - made(a))
}
/** Packages and courses are the others. */
export const inPart = ({ sale }: Work<unknown, Pick<SaleDto, 'kind'>>, part: Part) =>
  part === 'all' || part === (!sale ? 'visits' : sale.kind === 'product' ? 'products' : 'others')
/** Whole numbers only. Anything else becomes NaN, which the contract refuses. */
export const toCount = (text: string) => (/^\d{1,6}$/.test(text.trim()) ? Number(text) : NaN)
/** "12.5" percent → 1250. An empty field is 0. */
export const toBps = (text: string) => (text.trim() === '' ? 0 : /^\d{1,3}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : NaN)
/** Puts the lines in while someone types: 20270201 becomes 2027-02-01. */
export function maskDate(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].filter(Boolean).join('-')
}

/* ---------- Choosing a service ---------- */

export function priceOf(service: ServiceDto, pick: VisitItem, level: StaffLevel = 'junior') {
  const option = service.options.find(({ id }) => id === pick.optionId)
  const addons = service.addons.filter(({ id }) => pick.addonIds.includes(id))
  return (option?.pricePaise ?? 0) + addons.reduce((sum, { pricePaise }) => sum + pricePaise, 0) + (level === 'junior' ? 0 : service.levelExtraPaise[level])
}
export const fromPrice = (service: ServiceDto) => Math.min(...service.options.map(({ pricePaise }) => pricePaise))
/** Who can do it now. */
export const doersOf = (staff: readonly OwnedStaffDto[], serviceId: string) =>
  staff.filter((one) => one.isActive && one.serviceIds.includes(serviceId))

/* ---------- Opening hours ---------- */

export type Slot = { open: string; close: string }
export type HoursForm = Record<Weekday, Slot[]>

export const toForm = (hours: WeekHours | null | undefined): HoursForm =>
  Object.fromEntries(weekdays.map((day) => [day, (hours?.[day] ?? []).map((slot) => ({ ...slot }))])) as HoursForm
/** A closed day is left out. */
export const fromForm = (form: HoursForm): WeekHours => Object.fromEntries(weekdays.filter((day) => form[day].length).map((day) => [day, form[day]]))

/** Puts the colon in while someone types: 0930 becomes 09:30. */
export function maskTime(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits
}

/* ---------- Small helpers ---------- */

/** Up to two letters for a person without a photo: "Asha Rao" is AR. */
export const initialsOf = (name: string) =>
  name.split(/\s+/).map((word) => word.charAt(0).toUpperCase()).filter((letter) => letter && !/[\d()[\].,-]/.test(letter)).slice(0, 2).join('')

export const plural = (count: number, one: string, more = `${one}s`) => `${count} ${count === 1 ? one : more}`
export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
/** "Aloe gel, Wax" → ["Aloe gel", "Wax"] */
export const toList = (text: string) => [...new Set(text.split(',').map((part) => part.trim()).filter(Boolean))]
export const toMinutes = (text: string) => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : text.trim() === '' ? 0 : NaN)

/** An example of a name for each kind of service. */
export const exampleNames: Record<ServiceCategory, string> = {
  bridal: 'Bridal makeup', grooming: 'Beard styling', hair: 'Haircut', hair_treatment: 'Hair spa', laser: 'Laser hair removal', makeup: 'Party makeup', nails: 'Manicure', skin: 'Facial', spa: 'Body massage',
}

type SetupParts = {
  services: readonly Pick<ServiceDto, 'isActive' | 'id' | 'category'>[]
  staff: readonly OwnedStaffDto[]
  chairs: readonly Pick<ChairDto, 'isActive' | 'kind'>[]
}
/** What is still missing before customers can book. Spa and laser need a room, skin care and bridal take both, the rest needs a chair. */
export function missingSteps({ services, staff, chairs }: SetupParts) {
  const missing: ('services' | 'chairs' | 'rooms' | 'staff')[] = []
  const has = (kind: ChairDto['kind']) => chairs.some((one) => one.isActive && one.kind === kind)
  const offered = services.filter(({ isActive }) => isActive)
  if (!offered.length) missing.push('services')
  const onlyRoom = (category: ServiceCategory) => category === 'spa' || category === 'laser'
  const inBoth = (category: ServiceCategory) => category === 'skin' || category === 'bridal'
  const needsChair = offered.length ? offered.some(({ category }) => !onlyRoom(category) && !(inBoth(category) && has('room'))) : !has('room')
  if (needsChair && !has('chair')) missing.push('chairs')
  if (offered.some(({ category }) => onlyRoom(category)) && !has('room')) missing.push('rooms')
  if (!offered.some(({ id }) => doersOf(staff, id).length)) missing.push('staff')
  return missing
}

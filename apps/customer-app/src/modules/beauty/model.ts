import type { AppointmentDto, AppointmentItemDto, BeautyState, PlanDto, SaleDto, SalonDto, ServiceCategory, ServiceDto, SlotDto, StaffDto, VisitItem } from '@shared/contracts/beauty'
import type { WeekHours, Weekday } from '@shared/contracts/booking'

/** Words, prices and times of salon visits. No screens here. */

/* ---------- Dates, always Indian time: that is the time at the salon ---------- */

const DAY = 86_400_000
const IST = 330 * 60_000
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const satisfies readonly Weekday[]

/** The date of a moment, as "2026-12-31". */
export const dateOf = (at: number | string) => new Date(new Date(at).getTime() + IST).toISOString().slice(0, 10)
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
export const nextDays = (today: string, count: number) => Array.from({ length: count }, (_, i) => addDays(today, i))

/** The months with a day that can be chosen, as "2026-12". */
export const monthsFrom = (today: string, count: number) => [...new Set(nextDays(today, count).map((day) => day.slice(0, 7)))]
export const showMonth = (month: string) => `${months[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`

export function showDay(date: string, today: string) {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  const day = new Date(`${date}T00:00:00Z`)
  // Far ahead the year is not clear by itself.
  const year = date > addDays(today, 300) ? ` ${day.getUTCFullYear()}` : ''
  return `${weekdays[day.getUTCDay()]!.slice(0, 3)}, ${day.getUTCDate()} ${months[day.getUTCMonth()]}${year}`
}
const clock = (hour: number, minute: number) => `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
export function showTime(iso: string) {
  const at = new Date(new Date(iso).getTime() + IST)
  return clock(at.getUTCHours(), at.getUTCMinutes())
}
export const showWhen = (iso: string, today: string) => `${showDay(dateOf(iso), today)}, ${showTime(iso)}`

const clockOf = (time: string) => clock(Number(time.slice(0, 2)), Number(time.slice(3)))
/** The usual hours of a date, such as "10:00 am – 8:00 pm". */
export function hoursOn(hours: WeekHours, date: string) {
  const slots = hours[weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()]!] ?? []
  return slots.length ? slots.map(({ open, close }) => `${clockOf(open)} – ${clockOf(close)}`).join(', ') : 'Closed'
}

/** Free times in the parts of a day. */
export function byDayPart(slots: readonly SlotDto[]) {
  const parts: [name: string, slots: SlotDto[]][] = [['Morning', []], ['Afternoon', []], ['Evening', []]]
  for (const slot of slots) {
    const hour = new Date(new Date(slot.startAt).getTime() + IST).getUTCHours()
    parts[hour < 12 ? 0 : hour < 17 ? 1 : 2]![1].push(slot)
  }
  return parts.filter(([, list]) => list.length)
}

/* ---------- Words ---------- */

export const categoryNames: Record<ServiceCategory, string> = {
  bridal: 'Bridal', grooming: 'Grooming', hair: 'Hair', hair_treatment: 'Hair treatment', laser: 'Laser', makeup: 'Makeup', nails: 'Nails', skin: 'Skin', spa: 'Spa',
}
export const servesNames: Record<SalonDto['serves'], string> = { all: 'For everyone', men: 'For men', women: 'For women' }
export const levelNames = { expert: 'Expert', junior: 'Junior', senior: 'Senior' } as const

export const genderNames: Record<StaffDto['gender'], string> = { female: 'Female', male: 'Male', other: '' }

/** Services somebody can have. Nobody chosen: all of them. */
export const servicesFor = <T extends Pick<ServiceDto, 'forWhom'>>(services: readonly T[], who?: 'women' | 'men') =>
  services.filter(({ forWhom }) => !who || forWhom === 'all' || forWhom === who)
/** Only a salon with services for one of them alone needs the choice. */
export const asksWho = (services: readonly Pick<ServiceDto, 'forWhom'>[]) => services.some(({ forWhom }) => forWhom !== 'all')

/** What is happening with a visit, in words for the customer. */
export function describe({ status, movedBy, items, place }: Pick<AppointmentDto, 'status' | 'movedBy' | 'items' | 'place'>): string {
  if (status === 'rescheduled') return movedBy === 'salon' ? 'The salon asks for a new time' : 'Waiting for the salon to accept the new time'
  if (items.some(({ state }) => state === 'proposed')) return 'The salon suggests a change'
  const names: Record<Exclude<BeautyState, 'rescheduled'>, string> = {
    awaiting_payment: 'Waiting for your payment',
    cancelled: 'Cancelled',
    checked_in: place === 'home' ? 'The professional is with you' : 'You are at the salon',
    completed: 'Completed',
    confirmed: 'Confirmed',
    declined: 'The salon could not take this booking',
    expired: 'Not paid in time',
    in_service: 'In progress',
    no_show: 'Missed',
    on_the_way: 'On the way to you',
    requested: 'Waiting for the salon to accept',
  }
  return names[status]
}
const ended: readonly BeautyState[] = ['completed', 'no_show', 'expired', 'declined', 'cancelled']
export const isOpen = (status: BeautyState) => !ended.includes(status)
export const isLive = ({ state }: Pick<AppointmentItemDto, 'state'>) => state !== 'proposed' && state !== 'refused'

/** What the customer should know before cancelling. Empty when it can no longer be cancelled. */
export function cancelNote({ cancelFeePaise, paidPaise }: Pick<AppointmentDto, 'cancelFeePaise' | 'paidPaise'>, rupees: (paise: number) => string) {
  if (cancelFeePaise === null) return ''
  if (cancelFeePaise > 0) return `If you cancel now, ${rupees(cancelFeePaise)} is kept and ${rupees(paidPaise - cancelFeePaise)} goes to your wallet.`
  return paidPaise > 0 ? 'Cancelling now is free. Your money goes to your wallet.' : 'Cancelling now is free.'
}
export const canRepair = ({ repairUntil, state }: Pick<AppointmentItemDto, 'repairUntil' | 'state'>, now: number) =>
  state === 'done' && repairUntil !== null && Date.parse(repairUntil) > now

/* ---------- Packages, products and courses ---------- */

const saleWords: Record<SaleDto['status'], string> = {
  active: 'Active',
  awaiting_payment: 'Waiting for your payment',
  cancelled: 'Cancelled',
  completed: 'Completed',
  enrolled: 'Your seat is booked',
  expired: 'Not paid in time',
  placed: 'The salon is packing it',
  ready: 'Ready: collect it at the salon',
  reached_pickup: 'The delivery partner is at the salon',
  picked_up: 'On the way to you',
  reached_drop: 'The delivery partner is at your door',
}
export const describeSale = ({ status, kind, delivery }: Pick<SaleDto, 'status' | 'kind' | 'delivery'>) =>
  delivery && status === 'ready' ? (delivery.rider ? 'Packed: a delivery partner is coming' : 'Packed: looking for a delivery partner')
  : kind === 'product' && status === 'completed' ? (delivery ? 'Delivered' : 'Collected') : kind === 'plan' && status === 'completed' ? 'Used up or over' : saleWords[status]
export const isSaleOpen = ({ status }: Pick<SaleDto, 'status'>) => !['completed', 'cancelled', 'expired'].includes(status)

/** What comes back when a purchase is cancelled now. Empty when it cannot be cancelled. */
export function saleCancelNote({ cancelRefundPaise, paidPaise, kind }: Pick<SaleDto, 'cancelRefundPaise' | 'paidPaise' | 'kind'>, rupees: (paise: number) => string) {
  if (cancelRefundPaise === null) return ''
  if (!paidPaise) return 'Cancelling now is free.'
  if (!cancelRefundPaise) return 'It is too late for money back. Your seat goes to someone else if you cancel.'
  return `If you cancel now, ${rupees(cancelRefundPaise)} goes to your wallet${kind === 'plan' && cancelRefundPaise < paidPaise ? ' for the visits you did not use' : ''}.`
}
/** Kilometres in a straight line, as the server counts them. */
export function kmBetween(a: Place, b: Place) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2
  return 12_742 * Math.asin(Math.sqrt(h))
}
type Place = { latitude: number; longitude: number }
/** How much a package saves. 0 when it saves nothing. */
export const savingOf = ({ worthPaise, pricePaise }: Pick<PlanDto, 'worthPaise' | 'pricePaise'>) => Math.max(0, worthPaise - pricePaise)
export const percent = (bps: number) => `${bps / 100}%`

/** Packages that can pay for one of these services, or make them cheaper. */
export const plansFor = (sales: readonly SaleDto[], picks: readonly Pick<Choice, 'service' | 'optionId'>[]) =>
  sales.filter(
    ({ kind, status, sessions, discountBps }) =>
      kind === 'plan' && status === 'active' &&
      (discountBps > 0 || sessions.some(({ left, serviceId, optionId }) => left > 0 && picks.some((pick) => pick.service.id === serviceId && pick.optionId === optionId)))
  )

/* ---------- Choosing services ---------- */

export const MAX_ITEMS = 8
/** A chosen service, with what the pages show of it. */
export type Choice = { service: ServiceDto; optionId: string; addonIds: string[]; staff: StaffDto | null }

export const toItem = ({ service, optionId, addonIds, staff }: Choice): VisitItem => ({ addonIds, optionId, serviceId: service.id, staffId: staff?.id ?? null })
export function priceOf({ service, optionId, addonIds, staff }: Choice) {
  const option = service.options.find(({ id }) => id === optionId)
  const addons = service.addons.filter(({ id }) => addonIds.includes(id)).reduce((sum, { pricePaise }) => sum + pricePaise, 0)
  return (option?.pricePaise ?? 0) + addons + (staff && staff.level !== 'junior' ? service.levelExtraPaise[staff.level] : 0)
}
export const totalOf = (picks: readonly Choice[]) => picks.reduce((sum, pick) => sum + priceOf(pick), 0)
/** All minutes at the salon, with the waiting time. */
export function minutesOf({ service, optionId, addonIds }: Omit<Choice, 'staff'>) {
  const option = service.options.find(({ id }) => id === optionId)
  return (option?.minutes ?? 0) + service.addons.filter(({ id }) => addonIds.includes(id)).reduce((sum, { minutes }) => sum + minutes, 0) + service.gapMinutes + service.finishMinutes
}
export const nameOf = ({ service, optionId, addonIds }: Omit<Choice, 'staff'>) =>
  [service.options.find(({ id }) => id === optionId)?.label, ...service.addons.filter(({ id }) => addonIds.includes(id)).map(({ label }) => label)].filter(Boolean).join(' + ')
/** The price differs with the person, so nobody chosen means "from". */
export const isFromPrice = ({ service, staff }: Choice) => !staff && (service.levelExtraPaise.senior > 0 || service.levelExtraPaise.expert > 0)
export const duration = (minutes: number) => (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`)

/** Those that take bookings and have the best reviews. Without reviews the nearest one, as the server sent them. */
export const popularFirst = (salons: readonly SalonDto[]) =>
  [...salons].sort((a, b) => Number(b.isAcceptingBookings) - Number(a.isAcceptingBookings) || b.rating - a.rating || b.ratingCount - a.ratingCount)

const tabPages = ['visits', 'market', 'profile'] as const
/** Pages to look around. The others are steps with a button of their own at the bottom. */
const barPages: readonly string[] = [...tabPages, 'saved', 'salon', 'salons', 'shop', 'purchases']
/** The bar at the bottom: which button is on, and whether its own page is in front. Undefined on a page without the bar. */
export function barOf(pages: readonly { name: string }[]) {
  const front = pages.at(-1)
  if (front && !barPages.includes(front.name)) return undefined
  const tab = tabPages.find((name) => name === pages[0]?.name) ?? 'home'
  return { isRoot: pages.length === (tab === 'home' ? 0 : 1), tab }
}

/** Up to two letters for a person without a photo: "Asha Rao" is AR. */
export const initialsOf = (name: string) =>
  name.split(/\s+/).map((word) => word.charAt(0).toUpperCase()).filter((letter) => letter && !/[\d()[\].,-]/.test(letter)).slice(0, 2).join('')

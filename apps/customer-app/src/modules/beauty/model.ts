import type { AppointmentDto, AppointmentItemDto, BeautyState, SalonDto, ServiceCategory, ServiceDto, SlotDto, StaffDto, VisitItem } from '@shared/contracts/beauty'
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

export function showDay(date: string, today: string) {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  const day = new Date(`${date}T00:00:00Z`)
  return `${weekdays[day.getUTCDay()]!.slice(0, 3)}, ${day.getUTCDate()} ${months[day.getUTCMonth()]}`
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
  grooming: 'Grooming', hair: 'Hair', hair_treatment: 'Hair treatment', makeup: 'Makeup', nails: 'Nails', skin: 'Skin', spa: 'Spa',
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
export function describe({ status, movedBy, items }: Pick<AppointmentDto, 'status' | 'movedBy' | 'items'>): string {
  if (status === 'rescheduled') return movedBy === 'salon' ? 'The salon asks for a new time' : 'Waiting for the salon to accept the new time'
  if (items.some(({ state }) => state === 'proposed')) return 'The salon suggests a change'
  const names: Record<Exclude<BeautyState, 'rescheduled'>, string> = {
    awaiting_payment: 'Waiting for your payment',
    cancelled: 'Cancelled',
    checked_in: 'You are at the salon',
    completed: 'Completed',
    confirmed: 'Confirmed',
    declined: 'The salon could not take this booking',
    expired: 'Not paid in time',
    in_service: 'In progress',
    no_show: 'Missed',
    on_the_way: 'On the way',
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

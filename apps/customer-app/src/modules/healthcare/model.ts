import type { AppointmentDto, AppointmentMode, DoctorDto, HealthcareHome, HealthcareState, ServiceId, SlotListDto, Specialty } from '@shared/contracts/healthcare'

/** Words and times of appointments. No screens here. */

/* ---------- Dates, always Indian time: that is the time at the clinic ---------- */

const DAY = 86_400_000
const IST = 330 * 60_000
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')
const weekdays = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ')

/** The date of a moment, as "2026-12-31". */
export const dateOf = (at: number | string) => new Date(new Date(at).getTime() + IST).toISOString().slice(0, 10)
export const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
export const nextDays = (today: string, count: number) => Array.from({ length: count }, (_, i) => addDays(today, i))

export function showDay(date: string, today: string) {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  const day = new Date(`${date}T00:00:00Z`)
  return `${weekdays[day.getUTCDay()]}, ${day.getUTCDate()} ${months[day.getUTCMonth()]}`
}
const hourOf = (iso: string) => new Date(new Date(iso).getTime() + IST).getUTCHours()
export function showTime(iso: string) {
  const hour = hourOf(iso)
  return `${hour % 12 || 12}:${String(new Date(new Date(iso).getTime() + IST).getUTCMinutes()).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
}
export const showWhen = (iso: string, today: string) => `${showDay(dateOf(iso), today)}, ${showTime(iso)}`

type Slot = SlotListDto['slots'][number]
/** Free times in the parts of a day. */
export function byDayPart(slots: readonly Slot[]) {
  const parts: [name: string, slots: Slot[]][] = [['Morning', []], ['Afternoon', []], ['Evening', []]]
  for (const slot of slots) {
    const hour = hourOf(slot.startAt)
    parts[hour < 12 ? 0 : hour < 17 ? 1 : 2]![1].push(slot)
  }
  return parts.filter(([, list]) => list.length)
}

/* ---------- Words ---------- */

const names: Record<HealthcareState, string> = {
  arrived: 'You are at the clinic',
  awaiting_payment: 'Waiting for your payment',
  cancelled: 'Cancelled',
  completed: 'Completed',
  confirmed: 'Confirmed',
  declined: 'The clinic could not take this appointment',
  expired: 'Not paid in time',
  no_show: 'Missed',
  requested: 'Waiting for the clinic to accept',
}
const started: Partial<Record<AppointmentMode, string>> = { audio: 'You are in the consultation', chat: 'The chat has started', home: 'The visit has started', video: 'You are in the consultation' }
export const describe = (status: HealthcareState, mode: AppointmentMode = 'clinic') => (status === 'arrived' && started[mode]) || names[status]
/** Where the rest is paid, in words. */
export const payAt = (mode: AppointmentMode) => (mode === 'home' ? 'at the visit' : 'at the clinic')

/** Whether the call or chat can be joined now, or why not yet. Null: there is none. */
export function callNote(call: AppointmentDto['call'], now: number, today: string, isChat = false) {
  if (!call || now >= Date.parse(call.until)) return null
  if (now < Date.parse(call.from)) return { canJoin: false, note: `You can join from ${showWhen(call.from, today)}.` }
  if (isChat) return { canJoin: true, note: call.isClinicIn ? 'The doctor has written to you.' : 'You can write now. The doctor answers in the chat.' }
  return { canJoin: true, note: call.isClinicIn ? 'The doctor is waiting for you in the call.' : 'You can join now and wait for the doctor.' }
}
export const showMinutes = (minutes: number) =>
  minutes < 60 ? `${minutes} min` : [`${Math.floor(minutes / 60)} h`, minutes % 60 ? `${minutes % 60} min` : ''].filter(Boolean).join(' ')

export const isOpen = (status: HealthcareState) => ['awaiting_payment', 'requested', 'confirmed', 'arrived'].includes(status)
export const toneOf = (status: HealthcareState) => (isOpen(status) ? ('live' as const) : status === 'completed' ? ('done' as const) : ('off' as const))

/** What the customer should know before cancelling. Empty when it can no longer be cancelled. */
export function cancelNote({ cancelFeePaise, paidPaise }: Pick<AppointmentDto, 'cancelFeePaise' | 'paidPaise'>, rupees: (paise: number) => string) {
  if (cancelFeePaise === null) return ''
  if (cancelFeePaise > 0) return `If you cancel now, ${rupees(cancelFeePaise)} is kept and ${rupees(paidPaise - cancelFeePaise)} goes to your wallet.`
  return paidPaise > 0 ? 'Cancelling now is free. Your money goes to your wallet.' : 'Cancelling now is free.'
}

export const ratingOf = ({ rating, ratingCount }: Pick<DoctorDto, 'rating' | 'ratingCount'>) => (ratingCount ? `★ ${rating.toFixed(1)} (${ratingCount})` : 'New')
export const experienceOf = (years: number) => (years === 0 ? 'Less than a year of experience' : `${years} ${years === 1 ? 'year' : 'years'} of experience`)

type Search = { search: string; specialty: Specialty | undefined; place: { latitude: number; longitude: number } | undefined }
/** What is sent to look for doctors or clinics. */
export function searchQuery({ search, specialty, place }: Search) {
  const words = search.trim()
  const query = [
    ...(place ? [`latitude=${place.latitude}`, `longitude=${place.longitude}`] : []),
    ...(specialty ? [`specialty=${specialty}`] : []),
    ...(words ? [`search=${encodeURIComponent(words)}`] : []),
  ]
  return query.length ? `?${query.join('&')}` : ''
}

/** The services that open a list. The others have a page of their own. */
export type ListId = Exclude<ServiceId, 'ambulances' | 'records'>
/** The lists of the Doctors tab and of the Care tab. */
export const tabLists = { care: ['checkup', 'home'], doctors: ['doctors', 'online', 'clinic', 'hospital'] } as const satisfies Record<string, readonly ListId[]>
/** The lists the customer can open: those the admin shows. Online is one of them before calls work, and then says that they start soon. */
export const listsOf = ({ services }: Pick<HealthcareHome, 'services'>) =>
  services.flatMap(({ id, isShown }) => (!isShown || id === 'ambulances' || id === 'records' ? [] : [id]))

/** The appointment that comes next, or none. */
export const nextOf = (list: AppointmentDto[], now: number) =>
  list.filter(({ status, endAt }) => isOpen(status) && Date.parse(endAt) > now).sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0]

/** The shape of the banner at the top: that of its picture, so no words at its edges are cut off, but never a tower or a thin line. */
export const bannerShape = (width: number, height: number) => (width > 0 && height > 0 ? Math.min(3.2, Math.max(1.6, width / height)) : 2)

/** By the clock of the phone. */
export const greetingOf = (hour: number) => (hour < 5 || hour >= 17 ? 'Good evening' : hour < 12 ? 'Good morning' : 'Good afternoon')

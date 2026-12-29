import type { BookingState, PetDto, Place, RefusalReason, WalkState, Work, incidentKinds, walkEventKinds } from '@shared/contracts/pet-care'
import type { Appetite, Energy, StayKind, StayState } from '@shared/contracts/pet-care/stays'
import type { DocumentKind, OwnedProviderDto } from '@shared/contracts/pet-care/partner'

/** "120.50" → 12050. Undefined when it is not a price. */
export const toPaise = (text: string) => (/^\d{1,5}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : undefined)
export const inForm = (paise: number) => String(paise / 100)
/** Digits only. Undefined when it is not a whole number. */
export const toCount = (text: string) => (/^\d{1,3}$/.test(text.trim()) ? Number(text) : undefined)

/** The words of the sign-up (`serviceOffers`) and the work each one means here. */
const workOfOffer: Record<string, Work> = {
  Adoption: 'adoption', Boarding: 'boarding', Daycare: 'daycare', 'Food and accessories': 'shop', Grooming: 'grooming', Insurance: 'insurance', Livestock: 'livestock',
  'Pet photography': 'photography', 'Pet sitting': 'sitting', 'Pet transport': 'transport', Training: 'training', Veterinary: 'veterinary', Walking: 'walking',
}
export const worksOf = (offers: readonly string[]) => offers.flatMap((offer) => workOfOffer[offer] ?? [])

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** A day is "2026-12-24", always a day in India, which is 5:30 ahead of UTC all year. */
export const today = (now = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)
/** "24 Dec 2026" */
export const showDay = (day: string) => `${Number(day.slice(8))} ${months[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`

/** Puts the lines in while a date is typed: "2412" → "24/12". */
export function maskDate(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/')
}
/** "24/12/2026" → "2026-12-24". Undefined when there is no such day. */
export function toDay(text: string) {
  const [, date, month, year] = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim()) ?? []
  const day = `${year}-${month}-${date}`
  const at = new Date(`${day}T00:00:00Z`)
  // 31/02 would become the 3rd of March.
  return year && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : undefined
}
export const dayInForm = (day: string | null) => (day ? day.split('-').reverse().join('/') : '')

/** "Hindi, English" → ["Hindi", "English"], each one once. */
export const toList = (text: string) => [...new Set(text.split(',').map((word) => word.trim()).filter(Boolean))]

/** The needed papers that were not sent yet. */
export const missingPapers = (needed: readonly DocumentKind[], sent: readonly { kind: DocumentKind }[]) =>
  needed.filter((kind) => !sent.some((paper) => paper.kind === kind))

/** What the owner has to know about the registration of the vet, or the licence. '' when all is well. */
export function registrationWarning({ registrationUntil }: Pick<OwnedProviderDto, 'registrationUntil'>, now = today()) {
  if (!registrationUntil) return ''
  if (registrationUntil < now) return `The registration ended on ${showDay(registrationUntil)}. Customers cannot see you until you send the new one.`
  const days = Math.round((Date.parse(registrationUntil) - Date.parse(now)) / 86_400_000)
  return days <= 30 ? `The registration ends on ${showDay(registrationUntil)}. Send the new one in time to stay visible.` : ''
}

/* ---------- Times ---------- */

const MINUTE = 60_000
export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 1440 * MINUTE).toISOString().slice(0, 10)
/** "9:30 am", always in India. */
export function showClock(at: string) {
  const [hours = 0, minutes = '00'] = new Date(Date.parse(at) + 330 * MINUTE).toISOString().slice(11, 16).split(':').map((part, i) => (i ? part : Number(part))) as [number, string]
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'am' : 'pm'}`
}
/** "Today, 9:30 am" or "24 Dec 2026, 9:30 am" */
export function showTime(at: string, now = today()) {
  const day = today(new Date(at))
  return `${day === now ? 'Today' : day === addDays(now, 1) ? 'Tomorrow' : showDay(day)}, ${showClock(at)}`
}
/** "4 min left" */
export const timeLeft = (until: string, now = Date.now()) => {
  const minutes = Math.ceil((Date.parse(until) - now) / MINUTE)
  return minutes <= 0 ? 'Time is over' : minutes < 60 ? `${minutes} min left` : `${Math.floor(minutes / 60)} h ${minutes % 60} min left`
}
/** Puts the colon in while a time is typed: "0930" → "09:30". */
export function maskClock(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 4)
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits
}
/** Monday first. The numbers are those of the contract: 0 is Sunday. */
export const weekdays = [['1', 'Mon'], ['2', 'Tue'], ['3', 'Wed'], ['4', 'Thu'], ['5', 'Fri'], ['6', 'Sat'], ['0', 'Sun']] as const
export type Weekday = (typeof weekdays)[number][0]
export const weekdayName = (weekday: number) => weekdays.find(([id]) => Number(id) === weekday)![1]

/* ---------- Money and weight ---------- */

/** 1234550 → "₹12,345.50" */
export const rupees = (paise: number) =>
  `${paise < 0 ? '−' : ''}₹${(Math.abs(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: paise % 100 ? 2 : 0 })}`
/** "28.5" kg → 28500 g. Undefined when it is not a weight. */
export const toGrams = (text: string) => {
  const grams = /^\d{1,4}(\.\d{1,3})?$/.test(text.trim()) ? Math.round(Number(text) * 1000) : 0
  return grams > 0 && grams <= 2_000_000 ? grams : undefined
}

/* ---------- Bookings and walks ---------- */

export const bookingWords: Record<BookingState, string> = {
  requested: 'New', confirmed: 'Confirmed', checked_in: 'Arrived', in_service: 'In care', completed: 'Finished',
  declined: 'Declined', refused: 'Not treated', no_show: 'Did not come', cancelled: 'Cancelled',
}
export const walkWords: Record<WalkState, string> = {
  requested: 'Looking for a walker', assigned: 'You take it', pet_received: 'Dog is with you', in_progress: 'Walking', incident: 'Problem reported',
  returned: 'Finished', unfilled: 'Nobody took it', cancelled: 'Cancelled',
}
type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info'
export const toneOf = (status: BookingState | WalkState): Tone =>
  status === 'requested' ? 'warning'
  : status === 'incident' ? 'danger'
  : ['completed', 'returned'].includes(status) ? 'success'
  : ['confirmed', 'assigned', 'checked_in', 'in_service', 'pet_received', 'in_progress'].includes(status) ? 'info'
  : 'neutral'
/** There is still something to do. */
export const isOpen = (status: BookingState | WalkState) => ['requested', 'confirmed', 'checked_in', 'in_service', 'assigned', 'pet_received', 'in_progress', 'incident'].includes(status)
export const isTracked = (status: WalkState) => status === 'in_progress' || status === 'incident'

export const placeWords: Record<Place, string> = { center: 'At your place', home: 'At their home', van: 'With your van' }
export const refusalWords: Record<RefusalReason, string> = { illness: 'The pet is ill', aggression: 'The pet is aggressive', vaccination: 'No valid vaccination', other: 'Something else' }
export const incidentWords: Record<(typeof incidentKinds)[number], string> = {
  lost_pet: 'The pet is lost', injury: 'Injury', bite: 'Bite', conflict: 'Conflict', cruelty: 'Cruelty', other: 'Something else',
}
export const walkEventWords: Record<(typeof walkEventKinds)[number], string> = { toilet: 'Toilet', water: 'Water', rest: 'Rest', problem: 'Problem' }

export const temperWords: Record<PetDto['temperament'], string> = { friendly: 'Friendly', calm: 'Calm', playful: 'Playful', nervous: 'Nervous', aggressive: 'Aggressive' }

/* ---------- Stays ---------- */

export const stayWords: Record<StayState, string> = {
  requested: 'New', accepted: 'Waits for the payment', confirmed: 'Confirmed', checked_in: 'Arrived', in_care: 'In care', emergency: 'Emergency',
  ready_for_pickup: 'Ready for pickup', completed: 'Finished', declined: 'Declined', cancelled: 'Cancelled',
}
export const stayTone = (status: StayState) =>
  status === 'completed' ? 'success' : ['emergency', 'declined', 'cancelled'].includes(status) ? 'danger' : status === 'requested' ? 'warning' : 'info'
/** The pet is with the partner. */
export const isStaying = (status: StayState) => ['checked_in', 'in_care', 'emergency', 'ready_for_pickup'].includes(status)
export const unitOf: Record<StayKind, string> = { boarding: 'night', daycare: 'day' }
/** "2 nights", or "1 day" in daycare. */
export const nightWords = (count: number, kind: StayKind = 'boarding') => `${count} ${unitOf[kind]}${count === 1 ? '' : 's'}`
export const showDays = ({ firstDay, lastDay }: { firstDay: string; lastDay: string }) => (firstDay === lastDay ? showDay(firstDay) : `${showDay(firstDay)} to ${showDay(lastDay)}`)
export const energyWords: Record<Energy, string> = { calm: 'Calm', active: 'Active' }
export const appetiteWords: Record<Appetite, string> = { all: 'Ate everything', some: 'Ate a little', none: 'Did not eat' }

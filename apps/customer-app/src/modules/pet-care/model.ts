import type {
  BookingState, HealthRecordDto, IncidentInput, PetDto, Place, RefusalReason, ServicePrice, Species, WalkEvent, WalkPrice, WalkState,
} from '@shared/contracts/pet-care'
import type { Appetite, Energy, StayKind, StayState } from '@shared/contracts/pet-care/stays'

/* A day is "2026-12-24", always a day in India, whatever the clock of the phone says. India is 5:30 ahead of UTC all year. */
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const today = (now = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10)
/** "24 Dec 2026" */
export const showDay = (day: string) => `${Number(day.slice(8))} ${months[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`

/** Puts the lines in while a date is typed: "2412" → "24/12". */
export function maskDate(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8)
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('/')
}
/** "24/12/2026" → "2026-12-24". Empty stays empty. Undefined when there is no such day. */
export function toDay(text: string) {
  if (text.trim() === '') return ''
  const [, date, month, year] = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim()) ?? []
  const day = `${year}-${month}-${date}`
  const at = new Date(`${day}T00:00:00Z`)
  // 31/02 would become the 3rd of March.
  return year && !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === day ? day : undefined
}
/** "2026-12-24" → "24/12/2026", for a form. */
export const inForm = (day: string | null) => (day ? day.split('-').reverse().join('/') : '')

/** "28.5" kg → 28500 grams. Empty is null. Undefined when it is not a weight. */
export function toGrams(text: string) {
  const clean = text.trim().replace(',', '.')
  if (clean === '') return null
  return /^\d{1,4}(\.\d{1,3})?$/.test(clean) && Number(clean) > 0 ? Math.round(Number(clean) * 1000) : undefined
}
export const showWeight = (grams: number) => (grams < 1000 ? `${grams} g` : `${grams / 1000} kg`)

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`
/** "2 years", or "5 months" for a young one. */
export function ageOf(birthDate: string, now = today()) {
  const [year = 0, month = 0, day = 0] = birthDate.split('-').map(Number)
  const [thisYear = 0, thisMonth = 0, thisDay = 0] = now.split('-').map(Number)
  const old = (thisYear - year) * 12 + thisMonth - month - (thisDay < day ? 1 : 0)
  if (old < 1) return 'less than a month'
  return old < 24 ? plural(old, 'month') : plural(Math.floor(old / 12), 'year')
}

/** Animals with a coat that is brushed or cut. */
export const hasCoat = (species: Species) => ['dog', 'cat', 'rabbit', 'guinea_pig', 'hamster', 'other'].includes(species)

/** What a clinic, groomer or walker still needs to know. Empty: the profile is complete. */
export const missingOf = ({ nextVaccination, weightGrams }: Pick<PetDto, 'nextVaccination' | 'weightGrams'>) => [
  ...(weightGrams === null ? ['weight'] : []),
  ...(nextVaccination === null ? ['vaccination'] : []),
]

/** The line and the colour that tell where the vaccinations of a pet stand. */
export function vaccinationLine(next: PetDto['nextVaccination'], now = today()): { label: string; tone: 'live' | 'done' | 'off' } {
  if (!next) return { label: 'No vaccination written down', tone: 'live' }
  if (next.isOverdue) return { label: `${next.name} is overdue`, tone: 'off' }
  const days = Math.round((Date.parse(next.validUntil) - Date.parse(now)) / 86_400_000)
  if (days <= 30) return { label: `${next.name} due ${days === 0 ? 'today' : `in ${plural(days, 'day')}`}`, tone: 'live' }
  return { label: `Vaccinated until ${showDay(next.validUntil)}`, tone: 'done' }
}

/** The kinds a customer writes down. Papers come with the bookings. */
export const recordKinds = ['vaccination', 'allergy', 'medicine'] as const
export type RecordKind = (typeof recordKinds)[number]
export const recordNames: Record<RecordKind, { title: string; one: string; field: string; hint: string }> = {
  vaccination: { title: 'Vaccinations', one: 'vaccination', field: 'Vaccine', hint: 'Rabies' },
  allergy: { title: 'Allergies', one: 'allergy', field: 'Allergic to', hint: 'Chicken' },
  medicine: { title: 'Medicines', one: 'medicine', field: 'Medicine', hint: 'Name and dose' },
}

/** The words under a record. */
export function recordLine({ kind, happenedOn, validUntil, batch, writtenBy }: Pick<HealthRecordDto, 'kind' | 'happenedOn' | 'validUntil' | 'batch' | 'writtenBy'>) {
  const given = happenedOn && `${kind === 'vaccination' ? 'Given' : 'Since'} ${showDay(happenedOn)}`
  return [given, validUntil && `until ${showDay(validUntil)}`, batch && `batch ${batch}`, writtenBy && `by ${writtenBy}`].filter(Boolean).join(' · ')
}

/** The first problem of each field, by the name of the field. */
export const problemsOf = (issues: readonly { path: PropertyKey[]; message: string }[]) =>
  Object.fromEntries([...issues].reverse().map(({ path, message }) => [String(path[0] ?? 'all'), message])) as Record<string, string>

/* ---------- Times and distance ---------- */

const MINUTE = 60_000
export const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 1440 * MINUTE).toISOString().slice(0, 10)
/** "9:30 am", always in India. */
export function showClock(at: string) {
  const clock = new Date(Date.parse(at) + 330 * MINUTE).toISOString().slice(11, 16)
  const hours = Number(clock.slice(0, 2))
  return `${hours % 12 || 12}:${clock.slice(3)} ${hours < 12 ? 'am' : 'pm'}`
}
const week = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** "Today", "Tomorrow" or "Mon 4 Jan" */
export function dayName(day: string, now = today()) {
  if (day === now) return 'Today'
  if (day === addDays(now, 1)) return 'Tomorrow'
  return `${week[new Date(`${day}T00:00:00Z`).getUTCDay()]} ${Number(day.slice(8))} ${months[Number(day.slice(5, 7)) - 1]}`
}
export const showTime = (at: string, now = today()) => `${dayName(today(new Date(at)), now)}, ${showClock(at)}`
/** "9:30 pm" on that day → the moment. Every half hour from `from` to `to`, only those that are still to come. */
export function halfHours(day: string, earliest: Date, from = 6, to = 21) {
  const start = Date.parse(`${day}T00:00:00+05:30`)
  return Array.from({ length: (to - from) * 2 + 1 }, (_, i) => new Date(start + (from * 60 + i * 30) * MINUTE)).filter((at) => at >= earliest).map((at) => at.toISOString())
}
export const showKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km} km`)

/* ---------- Bookings and walks ---------- */

type Tone = 'live' | 'done' | 'off'
export const bookingWords: Record<BookingState, { label: string; tone: Tone }> = {
  requested: { label: 'Waiting for an answer', tone: 'live' },
  confirmed: { label: 'Confirmed', tone: 'live' },
  checked_in: { label: 'Arrived', tone: 'live' },
  in_service: { label: 'In care', tone: 'live' },
  completed: { label: 'Finished', tone: 'done' },
  declined: { label: 'Not possible', tone: 'off' },
  refused: { label: 'Not treated', tone: 'off' },
  no_show: { label: 'Missed', tone: 'off' },
  cancelled: { label: 'Cancelled', tone: 'off' },
}
export const walkWords: Record<WalkState, { label: string; tone: Tone }> = {
  requested: { label: 'Looking for a walker', tone: 'live' },
  assigned: { label: 'Walker found', tone: 'live' },
  pet_received: { label: 'With the walker', tone: 'live' },
  in_progress: { label: 'Walking now', tone: 'live' },
  incident: { label: 'Problem reported', tone: 'off' },
  returned: { label: 'Finished', tone: 'done' },
  unfilled: { label: 'No walker was free', tone: 'off' },
  cancelled: { label: 'Cancelled', tone: 'off' },
}
const ended = ['completed', 'declined', 'refused', 'no_show', 'cancelled', 'returned', 'unfilled']
/** It is still going on, or something is still to pay. */
export const isCurrent = ({ status, duePaise }: { status: BookingState | WalkState | StayState; duePaise: number }) =>
  !ended.includes(status) || (duePaise > 0 && ['completed', 'returned'].includes(status))

export const bookingSteps = ['Asked', 'Confirmed', 'Arrived', 'In care', 'Finished'] as const
export const walkSteps = ['Asked', 'Walker found', 'With the walker', 'Walking', 'Back home'] as const
const bookingOrder: readonly BookingState[] = ['requested', 'confirmed', 'checked_in', 'in_service', 'completed']
const walkOrder: readonly WalkState[] = ['requested', 'assigned', 'pet_received', 'in_progress', 'returned']
/** Where the timeline stands. -1: it ended on the way, so there is none. */
export const bookingStep = (status: BookingState) => bookingOrder.indexOf(status)
export const walkStep = (status: WalkState) => walkOrder.indexOf(status === 'incident' ? 'in_progress' : status)

export const placeWords: Record<Place, string> = { center: 'At their place', home: 'At your home', van: 'In their van at your door' }
export const refusalWords: Record<RefusalReason, string> = {
  illness: 'Your pet was too ill for this service.', aggression: 'Your pet was too upset to be treated safely.',
  vaccination: 'There was no valid vaccination.', other: 'It could not be done safely.',
}
export const incidentWords: Record<IncidentInput['kind'], string> = {
  lost_pet: 'My pet is lost', injury: 'Injury', bite: 'Bite', conflict: 'Conflict', cruelty: 'Cruel treatment', other: 'Something else',
}
export const walkEventWords: Record<WalkEvent['kind'], string> = { toilet: 'Toilet', water: 'Drank water', rest: 'Rested', problem: 'Problem' }

/** When cancelling costs nothing, for under the price. */
export const cancelWords = (freeCancelHours: number, fee: string) =>
  `Cancelling is free until ${freeCancelHours === 0 ? 'the start' : `${plural(freeCancelHours, 'hour')} before`}${fee && freeCancelHours ? `; later ${fee} of a payment is kept` : ''}.`

/** What a walk costs for this many dogs. */
export const walkTotal = ({ pricePaise, extraPetPaise }: Pick<WalkPrice, 'pricePaise' | 'extraPetPaise'>, dogs: number) => pricePaise + Math.max(0, dogs - 1) * extraPetPaise

/** The cheapest price of a service for this pet, or null when it is not done for such an animal. */
export const priceOf = (prices: readonly ServicePrice[], { species, size }: Pick<PetDto, 'species' | 'size'>) =>
  prices.find((price) => price.species === species && price.size === size) ?? prices.find((price) => price.species === species && price.size === 'any') ?? null

/* ---------- Stays ---------- */

export const stayWords: Record<StayState, { label: string; tone: Tone }> = {
  requested: { label: 'Waiting for an answer', tone: 'live' },
  accepted: { label: 'Accepted, please pay', tone: 'live' },
  confirmed: { label: 'Confirmed', tone: 'live' },
  checked_in: { label: 'Arrived', tone: 'live' },
  in_care: { label: 'In care', tone: 'live' },
  emergency: { label: 'Emergency', tone: 'off' },
  ready_for_pickup: { label: 'Ready for pickup', tone: 'live' },
  completed: { label: 'Finished', tone: 'done' },
  declined: { label: 'Not possible', tone: 'off' },
  cancelled: { label: 'Cancelled', tone: 'off' },
}
export const staySteps = ['Asked', 'Accepted', 'Paid', 'In care', 'Ready for pickup', 'Home again'] as const
const stayOrder: readonly StayState[] = ['requested', 'accepted', 'confirmed', 'in_care', 'ready_for_pickup', 'completed']
/** -1: it ended on the way. */
export const stayStep = (status: StayState) => stayOrder.indexOf(status === 'checked_in' || status === 'emergency' ? 'in_care' : status)
/** "2 nights", or "1 day" in daycare. */
export const nightWords = (count: number, kind: StayKind = 'boarding') => plural(count, unitOf[kind])
const unitOf: Record<StayKind, string> = { boarding: 'night', daycare: 'day' }
export const showDays = ({ firstDay, lastDay }: { firstDay: string; lastDay: string }) => (firstDay === lastDay ? showDay(firstDay) : `${showDay(firstDay)} to ${showDay(lastDay)}`)
export const energyWords: Record<Energy, string> = { calm: 'the calm group', active: 'the active group' }
export const appetiteWords: Record<Appetite, string> = { all: 'Ate everything', some: 'Ate a little', none: 'Did not eat' }
export const stayCancelWords = (freeDays: number, nightPrice: string, kind: StayKind = 'boarding') =>
  `Cancelling is free until ${freeDays === 0 ? 'the first day' : `${plural(freeDays, 'day')} before`}; later one ${unitOf[kind]}, ${nightPrice}, is kept.`
/** "5000" → 500000. Undefined when it is not an amount. */
export const toPaise = (rupees: string) => (/^\d{1,6}(\.\d{1,2})?$/.test(rupees.trim()) ? Math.round(Number(rupees) * 100) : undefined)

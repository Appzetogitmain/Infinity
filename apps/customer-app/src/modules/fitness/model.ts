import type { ActivityId, BookingDto, MembershipDto, SessionDto, VenueDto } from '@shared/contracts/fitness'

/* Days and times are always those of India, whatever the clock of the phone says. India is 5:30 ahead of UTC all year. */
const INDIA = 330 * 60_000
const DAY = 86_400_000
const inIndia = (at: Date) => new Date(at.getTime() + INDIA)
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY).toISOString().slice(0, 10)
export const today = (now = new Date()) => inIndia(now).toISOString().slice(0, 10)
/** The days from one on, itself first. */
export const daysFrom = (first: string, count: number) => Array.from({ length: Math.max(0, count) }, (_, i) => addDays(first, i))
/** "2026-12-24" → "Thu 24 Dec", and "Today" for today. */
export function showDay(day: string, now = today()) {
  if (day === now) return 'Today'
  const at = new Date(`${day}T00:00:00Z`)
  return `${weekdays[at.getUTCDay()]} ${at.getUTCDate()} ${months[at.getUTCMonth()]}`
}
/** "24 Dec 2026" */
export const fullDay = (day: string) => `${Number(day.slice(8))} ${months[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`
export const dayOf = (iso: string) => inIndia(new Date(iso)).toISOString().slice(0, 10)
/** 7:05 pm */
export function showTime(iso: string) {
  const at = inIndia(new Date(iso))
  const hour = at.getUTCHours()
  return `${hour % 12 || 12}:${String(at.getUTCMinutes()).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The first problem with the names of guests, or ''. */
export const guestProblem = (guests: readonly string[]) => (guests.some((name) => name.trim().length < 2) ? 'Enter the name of each guest.' : '')

/** The customer's own place is free with a membership. Guests always pay. The server counts again. */
export const totalOf = (pricePaise: number, guests: number, usesMembership: boolean) => pricePaise * (guests + (usesMembership ? 0 : 1))

/** The membership that pays for this class, if there is one. */
export const coveringMembership = (memberships: readonly MembershipDto[], session: Pick<SessionDto, 'venue' | 'startsAt'> & Partial<Pick<SessionDto, 'category'>>, serviceOf: (kind: string) => string | undefined = () => undefined) => {
  const day = dayOf(session.startsAt)
  return memberships.find(
    ({ venue, status, plan, startDay, endDay, freeze, rules }) =>
      venue.id === session.venue.id && (session.category === 'gym_slot' || (plan.includesClasses && (!rules?.services.length || rules.services.includes(serviceOf(session.category ?? '') ?? '')))) && (status === 'active' || status === 'frozen') &&
      day >= startDay && day <= endDay && !(freeze && day >= freeze.from && day <= freeze.to)
  )
}

type Tone = 'live' | 'done' | 'off'
/** What the pill of a booking says. */
export function describeBooking({ status, isOffered, waitlistNumber }: Pick<BookingDto, 'status' | 'isOffered' | 'waitlistNumber'>): { label: string; tone: Tone } {
  if (status === 'waitlisted') return isOffered ? { label: 'Place offered', tone: 'live' } : { label: `Waitlist ${waitlistNumber ?? ''}`.trim(), tone: 'live' }
  const labels: Record<Exclude<BookingDto['status'], 'waitlisted'>, [string, Tone]> = {
    requested: ['Waiting for an answer', 'live'],
    awaiting_payment: ['Payment needed', 'live'],
    confirmed: ['Booked', 'done'],
    checked_in: ['Checked in', 'done'],
    completed: ['Attended', 'done'],
    no_show: ['Missed', 'off'],
    expired: ['Expired', 'off'],
    cancelled: ['Cancelled', 'off'],
  }
  const [label, tone] = labels[status]
  return { label, tone }
}
export function describeMembership({ status, startDay }: Pick<MembershipDto, 'status' | 'startDay'>, now = today()): { label: string; tone: Tone } {
  if (status === 'active' && startDay > now) return { label: `Starts ${showDay(startDay, now)}`, tone: 'live' }
  const labels: Record<MembershipDto['status'], [string, Tone]> = {
    awaiting_payment: ['Payment needed', 'live'], active: ['Active', 'done'], frozen: ['Frozen', 'live'], expired: ['Ended', 'off'], cancelled: ['Cancelled', 'off'],
  }
  const [label, tone] = labels[status]
  return { label, tone }
}

/** Still to come, the next one first; then the others, the newest first. */
export function splitBookings<T extends Pick<BookingDto, 'status' | 'startsAt'>>(bookings: readonly T[]) {
  const isOpen = ({ status }: T) => ['requested', 'awaiting_payment', 'waitlisted', 'confirmed', 'checked_in'].includes(status)
  return {
    upcoming: bookings.filter(isOpen).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    past: bookings.filter((booking) => !isOpen(booking)).sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
  }
}

/** "4:05" until the deadline. '' when it is over. */
export function timeLeft(iso: string, now = Date.now()) {
  const seconds = Math.ceil((Date.parse(iso) - now) / 1000)
  return seconds > 0 ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : ''
}

/** The day a renewal starts, or undefined when it is too early for one. `ahead` is how far ahead one can be bought. */
export function renewalDay({ status, endDay }: Pick<MembershipDto, 'status' | 'endDay'>, ahead: number, now = today()) {
  if (status !== 'active' && status !== 'expired') return undefined
  const next = addDays(endDay, 1)
  if (next < now) return now
  return next <= addDays(now, ahead) ? next : undefined
}

/** Whose picture a booking shows: the kind of class, or a gym for a day pass. */
export const activityOf = ({ session }: Pick<BookingDto, 'session'>): ActivityId => {
  const kind = session?.category
  if (!kind || kind === 'gym_slot') return 'gym'
  return ['training', 'coaching', 'weight', 'assessment', 'home'].includes(kind) ? 'trainer' : (kind as ActivityId)
}

/** "Ages 6 to 12", "From 18 years", or '' for a normal class. */
export const agesOf = ({ minAge, maxAge }: Pick<SessionDto, 'minAge' | 'maxAge'>) =>
  minAge !== null && maxAge !== null ? `Ages ${minAge} to ${maxAge}` : minAge !== null ? `From ${minAge} years` : maxAge !== null ? `Up to ${maxAge} years` : ''

/** What the big card on the first page says about the next booking. */
export function nextStep({ status, isOffered, kind, session }: Pick<BookingDto, 'status' | 'isOffered' | 'kind' | 'session'>) {
  if (status === 'requested') return { button: 'View', title: 'WAITING FOR AN ANSWER' }
  if (status === 'awaiting_payment') return { button: 'Pay now', title: 'PAY TO KEEP IT' }
  if (isOffered) return { button: 'Take it', title: 'A PLACE OPENED' }
  if (status === 'waitlisted') return { button: 'View', title: 'ON THE WAITLIST' }
  return { button: session?.isOnline ? 'Join' : status === 'confirmed' ? 'Check in' : 'View', title: kind === 'class' ? 'NEXT CLASS' : 'NEXT VISIT' }
}

export const sorts = [['near', 'Nearest'], ['rating', 'Best rated'], ['price', 'Lowest price']] as const
export type Sort = (typeof sorts)[number][0]
type Listed = Pick<VenueDto, 'distanceKm' | 'fromPaise' | 'rating'>
/** Venues without a price, a rating or a distance go last. */
export function sortVenues<T extends Listed>(venues: readonly T[], sort: Sort) {
  const rank = ({ distanceKm, fromPaise, rating }: T) => (sort === 'near' ? (distanceKm ?? Infinity) : sort === 'price' ? (fromPaise ?? Infinity) : -rating)
  // Infinity less Infinity is not a number.
  return [...venues].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) - rank(b)))
}

/** The middle of the places, and a zoom that shows all of them on a phone. */
export function viewOf(places: readonly { latitude: number; longitude: number }[]) {
  const between = (values: number[]) => [Math.min(...values), Math.max(...values)] as const
  const [south, north] = between(places.map(({ latitude }) => latitude))
  const [west, east] = between(places.map(({ longitude }) => longitude))
  const wide = Math.max(north - south, east - west, 0.01)
  return { latitude: (south + north) / 2, longitude: (west + east) / 2, zoom: Math.min(14, Math.max(8, Math.log2(360 / wide) - 0.6)) }
}

/** "64.5" kg → 64500. Null when empty, undefined when it is not a number. */
export const gramsOf = (typed: string) => (typed.trim() === '' ? null : /^\d{1,3}([.,]\d)?$/.test(typed.trim()) ? Math.round(Number(typed.trim().replace(',', '.')) * 1000) : undefined)

type Found = Pick<VenueDto, 'facilities' | 'openTime' | 'closeTime' | 'closures' | 'fromPaise' | 'rating' | 'services'>
export type VenueFilter = { facilities: readonly string[]; isOpenNow: boolean; minRating: number; maxPaise: number; service: string }
export const noVenueFilter: VenueFilter = { facilities: [], isOpenNow: false, maxPaise: 0, minRating: 0, service: '' }
/** Whether the doors are open. A place that closes after midnight is open late in the evening too. */
export function isOpenAt({ openTime, closeTime, closures }: Pick<VenueDto, 'openTime' | 'closeTime' | 'closures'>, now = new Date()) {
  const clock = inIndia(now).toISOString().slice(11, 16)
  const day = today(now)
  if (closures.some(({ from, to }) => day >= from && day <= to)) return false
  if (!openTime) return true
  return openTime <= closeTime ? clock >= openTime && clock < closeTime : clock >= openTime || clock < closeTime
}
export const pickVenues = <T extends Found>(venues: readonly T[], { facilities, isOpenNow, minRating, maxPaise, service }: VenueFilter, now = new Date()) =>
  venues.filter((one) =>
    facilities.every((name) => one.facilities.includes(name)) && (!isOpenNow || isOpenAt(one, now)) && one.rating >= minRating && (!maxPaise || (one.fromPaise !== null && one.fromPaise <= maxPaise)) && (!service || one.services.includes(service))
  )

/** "December 2026" */
export const monthOf = (day: string) =>
  `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`
/** "Sat" and "26" */
export const dayParts = (day: string) => [weekdays[new Date(`${day}T00:00:00Z`).getUTCDay()]!, String(Number(day.slice(8)))] as const
/** Five weeks for the calendar, from the Sunday before today, in rows of seven. */
export function calendarWeeks(now = today()) {
  const days = daysFrom(addDays(now, -new Date(`${now}T00:00:00Z`).getUTCDay()), 35)
  return Array.from({ length: 5 }, (_, week) => days.slice(week * 7, week * 7 + 7))
}

export const classSorts = [['time', 'By time'], ['near', 'Nearest'], ['price', 'Lowest price']] as const
export type ClassSort = (typeof classSorts)[number][0]
export type ClassFilter = { search: string; level: SessionDto['level'] | ''; onlyFree: boolean; onlyOpen: boolean; sort: ClassSort }
type Sorted = Pick<SessionDto, 'name' | 'trainerName' | 'venue' | 'level' | 'startsAt' | 'pricePaise' | 'placesLeft' | 'waiting' | 'distanceKm'>
/** Nobody else gets a place before those who already wait. */
export const isFullClass = ({ placesLeft, waiting }: Pick<SessionDto, 'placesLeft' | 'waiting'>) => placesLeft === 0 || waiting > 0
/** A class for all levels also fits someone who asks for one level. */
export function pickClasses<T extends Sorted>(classes: readonly T[], { search, level, onlyFree, onlyOpen, sort }: ClassFilter) {
  const words = search.trim().toLowerCase()
  const rank = ({ distanceKm, pricePaise }: T) => (sort === 'near' ? (distanceKm ?? Infinity) : sort === 'price' ? pricePaise : 0)
  return classes
    .filter((one) => `${one.name} ${one.trainerName} ${one.venue.name}`.toLowerCase().includes(words))
    .filter((one) => (!level || one.level === level || one.level === 'all') && (!onlyFree || one.pricePaise === 0) && (!onlyOpen || !isFullClass(one)))
    .sort((a, b) => (rank(a) === rank(b) ? a.startsAt.localeCompare(b.startsAt) : rank(a) - rank(b)))
}

/** The customer's own booking of a class, if it still counts. */
export const bookingOf = <T extends Pick<BookingDto, 'session' | 'status'>>(bookings: readonly T[], sessionId: string) =>
  bookings.find(({ session, status }) => session?.id === sessionId && ['requested', 'awaiting_payment', 'waitlisted', 'confirmed', 'checked_in', 'completed'].includes(status))

/** Width by height of the pictures behind the big card. The left half is dark and empty, the subject stands on the right. */
export const BANNER_RATIO = 1080 / 402
const SUBJECT_FROM = 0.57
/**
 * Where the picture goes behind a card of this size: it always covers the card and is never stretched. On a narrow card
 * it is wider than the card, and then it moves left only as far as the words, which take the left half, stay readable.
 */
export function bannerPlace(width: number, height: number) {
  const wide = Math.max(width, height * BANNER_RATIO)
  const left = Math.min(0, Math.max(width - wide, width / 2 - SUBJECT_FROM * wide))
  return { height: wide / BANNER_RATIO, left, top: (height - wide / BANNER_RATIO) / 2, width: wide }
}

/** How many cards and tiles stand side by side: two and four on a phone, more on an unfolded phone or a tablet. */
export const columnsFor = (width: number) => ({ cards: width >= 860 ? 4 : width >= 560 ? 3 : 2, tiles: width >= 560 ? 8 : 4 })

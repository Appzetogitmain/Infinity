import type { DayExceptions, WeekHours } from '@contracts/booking'
import type { StaffLevel, VisitItem } from '@contracts/beauty'
import { db } from '@/config/database'
import { addDays, dateOf, openOn, overlap, startOfDate, type Span } from '@/core/booking/hours'
import { takenBetween } from '@/core/booking/calendar'
import { findStarts, placeVisit, type Bookable, type Placed, type Step, type Work } from '@/core/booking/slots'
import type { BeautyStaff, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { choiceOf, placeKindsFor, placesFor, priceOf, priceWithPlan, workOf, type Choice } from './rules'
import { toServiceDto } from './salons.service'

type Tx = Prisma.TransactionClient
const MINUTE = 60_000
/** Stands for the home of the customer where a visit needs a place. It is never in the calendar. */
export const HOME = 'home'

export const salonParts = {
  chairs: { where: { isActive: true }, orderBy: { name: 'asc' } },
  staff: { where: { isActive: true }, orderBy: { name: 'asc' } },
  services: { where: { isActive: true } },
} as const
export type SalonFull = Prisma.BeautySalonGetPayload<{ include: typeof salonParts }>

export async function loadSalon(id: string, client: Tx = db): Promise<SalonFull> {
  const salon = await client.beautySalon.findUnique({ where: { id }, include: salonParts })
  if (!salon) throw ApiError.notFound('Salon')
  return salon
}

/** Why a customer cannot book here. Empty when they can. */
export function closedReason(salon: SalonFull) {
  if (salon.status !== 'approved' || !salon.isActive) return 'This salon is not available.'
  if (!salon.isAcceptingBookings) return 'This salon is not taking bookings right now.'
  return ''
}

/** Why laser cannot be done here on a date. Empty when it can. */
export function clinicReason(salon: Pick<SalonFull, 'clinicStatus' | 'clinicUntil'>, date: string) {
  if (salon.clinicStatus !== 'approved' || !salon.clinicUntil) return 'This salon has no checked licence for laser.'
  return salon.clinicUntil.toISOString().slice(0, 10) < date ? 'The licence of this salon for laser ends before this day.' : ''
}

/** One chosen service, ready to be planned. */
export type Line = {
  service: ReturnType<typeof toServiceDto>
  choice: Choice
  work: Work
  staff: BeautyStaff[]
  /** A free repair has its own price. */
  fixedPrice?: number
  /** The visit of a package that pays for it, and the discount of a membership. */
  sessionId?: string
  discountBps?: number
}

const levels: StaffLevel[] = ['junior', 'senior', 'expert']

export function toLines(salon: SalonFull, items: VisitItem[], isHome = false): Line[] {
  return items.map((item, index) => {
    const row = salon.services.find(({ id }) => id === item.serviceId)
    if (!row) throw ApiError.conflict('A service is no longer offered. Please choose again.', 'SERVICE_GONE')
    const service = toServiceDto(row)
    const choice = choiceOf(service, item.optionId, item.addonIds)
    if (!choice) throw ApiError.conflict(`"${service.name}" has changed. Please choose again.`, 'SERVICE_CHANGED')
    if (isHome && !service.isAtHome) {
      throw ApiError.validation({ [`items.${index}.serviceId`]: `"${service.name}" is only done at the salon.` })
    }
    const noClinic = service.category === 'laser' && clinicReason(salon, dateOf(new Date()))
    if (noClinic) throw ApiError.validation({ [`items.${index}.serviceId`]: noClinic })
    // Anyone: the lowest price first.
    const staff = salon.staff
      .filter((one) => one.serviceIds.includes(service.id) && (!item.staffId || one.id === item.staffId))
      .filter((one) => service.category !== 'laser' || one.qualification)
      .sort((a, b) => levels.indexOf(a.level as StaffLevel) - levels.indexOf(b.level as StaffLevel))
    if (!staff.length) {
      throw ApiError.validation({
        [`items.${index}.staffId`]: item.staffId ? `This person does not do "${service.name}".` : `Nobody does "${service.name}" at the moment.`,
      })
    }
    if (!isHome && !placesFor(service.category, salon.chairs).length) {
      const place = placeKindsFor(service.category)[0]
      throw ApiError.validation({ [`items.${index}.serviceId`]: `"${service.name}" needs a ${place}, and this salon has none in use yet.` })
    }
    return { service, choice, work: workOf(choice, service), staff }
  })
}

export const salonHours = (salon: SalonFull, date: string) =>
  openOn(date, salon.hours as WeekHours, salon.exceptions as DayExceptions)

const staffHours = (salon: SalonFull, person: BeautyStaff, date: string) => {
  const own = openOn(date, (person.hours ?? salon.hours) as WeekHours, person.exceptions as DayExceptions)
  return overlap(salonHours(salon, date), own)
}

/** Everything that can be locked in the calendar of a salon. */
export const resourcesOf = (salon: SalonFull) => [...salon.staff, ...salon.chairs].map(({ id }) => id)

export const wholeDay = (date: string): Span => ({ start: startOfDate(date), end: startOfDate(addDays(date, 1)) })

/** The steps of a visit with the hours and the taken time of one day. On the way to a customer somebody is not free. */
export async function toSteps(salon: SalonFull, lines: Line[], date: string, client: Tx = db, exceptOrderId?: string, travelMinutes: number | null = null): Promise<Step[]> {
  const taken = await takenBetween(resourcesOf(salon), wholeDay(date), client, exceptOrderId)
  const open = salonHours(salon, date)
  const away = (travelMinutes ?? 0) * MINUTE
  const busyOf = (id: string) => (taken.get(id) ?? []).map(({ start, end }) => ({ start: start - away, end: end + away }))
  const people = new Map(
    salon.staff.map((one): [string, Bookable] => [one.id, { id: one.id, open: staffHours(salon, one, date), busy: busyOf(one.id) }])
  )
  return lines.map(({ service, work, staff }) => ({
    work,
    places: travelMinutes !== null ? [{ id: HOME, open: [wholeDay(date)], busy: [] }] : placesFor(service.category, salon.chairs).map(({ id }) => ({ id, open, busy: taken.get(id) ?? [] })),
    people: staff.map(({ id }) => people.get(id)!),
  }))
}

/** One person goes to the home of a customer and does everything there. */
const onePerson = (steps: Step[]): Step[][] =>
  steps[0]!.people
    .filter(({ id }) => steps.every(({ people }) => people.some((one) => one.id === id)))
    .map(({ id }) => steps.map((step) => ({ ...step, people: step.people.filter((one) => one.id === id) })))

export function planVisit(steps: Step[], start: number, isHome: boolean) {
  if (!isHome) return placeVisit(steps, start)
  for (const own of onePerson(steps)) {
    const placed = placeVisit(own, start)
    if (placed) return placed
  }
  return null
}
export function findTimes(steps: Step[], within: Span[], stepMinutes: number, earliest: number, isHome: boolean) {
  if (!isHome) return findStarts(steps, within, stepMinutes, earliest)
  const byStart = new Map<number, ReturnType<typeof findStarts>[number]>()
  for (const own of onePerson(steps)) {
    for (const found of findStarts(own, within, stepMinutes, earliest)) if (!byStart.has(found.start)) byStart.set(found.start, found)
  }
  return [...byStart.values()].sort((a, b) => a.start - b.start)
}
export const canOnePerson = (lines: Line[]) => lines[0]!.staff.some(({ id }) => lines.every(({ staff }) => staff.some((one) => one.id === id)))

export const pricesOf = (lines: Line[], placed: Placed[]) =>
  lines.map(({ fixedPrice, choice, service, staff, sessionId, discountBps = 0 }, i) => {
    const person = staff.find(({ id }) => id === placed[i]!.personId)!
    return fixedPrice ?? priceWithPlan(priceOf(choice, service, person.level as StaffLevel), choice.option.pricePaise, Boolean(sessionId), discountBps)
  })
export const sum = (list: number[]) => list.reduce((total, part) => total + part, 0)

/** The rows of the calendar for these steps. */
export const takenBy = (placed: Placed[], travelMinutes: number | null = null) =>
  travelMinutes !== null ? takenAway(placed, travelMinutes) : placed.flatMap(({ personId, placeId, personBusy, placeBusy }) => [
    ...personBusy.map((span) => ({ ...span, resourceId: personId })),
    ...placeBusy.map((span) => ({ ...span, resourceId: placeId })),
  ])

/** At a home: each person from leaving until they are back. The home itself is not in the calendar. */
function takenAway(placed: Placed[], travelMinutes: number) {
  return [...new Set(placed.map(({ personId }) => personId))].map((resourceId) => {
    const spans = placed.filter(({ personId }) => personId === resourceId).flatMap(({ personBusy }) => personBusy)
    return {
      resourceId,
      start: Math.min(...spans.map(({ start }) => start)) - travelMinutes * MINUTE,
      end: Math.max(...spans.map(({ end }) => end)) + travelMinutes * MINUTE,
    }
  })
}

/** A visit starts and ends on one day, inside the opening hours. */
export const dayOf = (at: Date) => dateOf(at)

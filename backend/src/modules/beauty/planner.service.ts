import type { DayExceptions, WeekHours } from '@contracts/booking'
import type { StaffLevel, VisitItem } from '@contracts/beauty'
import { db } from '@/config/database'
import { addDays, dateOf, openOn, overlap, startOfDate, type Span } from '@/core/booking/hours'
import { takenBetween } from '@/core/booking/calendar'
import type { Bookable, Placed, Step, Work } from '@/core/booking/slots'
import type { BeautyStaff, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { choiceOf, placeKindsFor, placesFor, priceOf, workOf, type Choice } from './rules'
import { toServiceDto } from './salons.service'

type Tx = Prisma.TransactionClient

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

/** One chosen service, ready to be planned. */
export type Line = {
  service: ReturnType<typeof toServiceDto>
  choice: Choice
  work: Work
  staff: BeautyStaff[]
  /** A free repair has its own price. */
  fixedPrice?: number
}

const levels: StaffLevel[] = ['junior', 'senior', 'expert']

export function toLines(salon: SalonFull, items: VisitItem[]): Line[] {
  return items.map((item, index) => {
    const row = salon.services.find(({ id }) => id === item.serviceId)
    if (!row) throw ApiError.conflict('A service is no longer offered. Please choose again.', 'SERVICE_GONE')
    const service = toServiceDto(row)
    const choice = choiceOf(service, item.optionId, item.addonIds)
    if (!choice) throw ApiError.conflict(`"${service.name}" has changed. Please choose again.`, 'SERVICE_CHANGED')
    // Anyone: the lowest price first.
    const staff = salon.staff
      .filter((one) => one.serviceIds.includes(service.id) && (!item.staffId || one.id === item.staffId))
      .sort((a, b) => levels.indexOf(a.level as StaffLevel) - levels.indexOf(b.level as StaffLevel))
    if (!staff.length) {
      throw ApiError.validation({
        [`items.${index}.staffId`]: item.staffId ? `This person does not do "${service.name}".` : `Nobody does "${service.name}" at the moment.`,
      })
    }
    if (!placesFor(service.category, salon.chairs).length) {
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

/** The steps of a visit with the hours and the taken time of one day. */
export async function toSteps(salon: SalonFull, lines: Line[], date: string, client: Tx = db, exceptOrderId?: string): Promise<Step[]> {
  const taken = await takenBetween(resourcesOf(salon), wholeDay(date), client, exceptOrderId)
  const open = salonHours(salon, date)
  const people = new Map(
    salon.staff.map((one): [string, Bookable] => [one.id, { id: one.id, open: staffHours(salon, one, date), busy: taken.get(one.id) ?? [] }])
  )
  return lines.map(({ service, work, staff }) => ({
    work,
    places: placesFor(service.category, salon.chairs).map(({ id }) => ({ id, open, busy: taken.get(id) ?? [] })),
    people: staff.map(({ id }) => people.get(id)!),
  }))
}

export const pricesOf = (lines: Line[], placed: Placed[]) =>
  lines.map(({ fixedPrice, choice, service, staff }, i) => {
    const person = staff.find(({ id }) => id === placed[i]!.personId)!
    return fixedPrice ?? priceOf(choice, service, person.level as StaffLevel)
  })
export const sum = (list: number[]) => list.reduce((total, part) => total + part, 0)

/** The rows of the calendar for these steps. */
export const takenBy = (placed: Placed[]) =>
  placed.flatMap(({ personId, placeId, personBusy, placeBusy }) => [
    ...personBusy.map((span) => ({ ...span, resourceId: personId })),
    ...placeBusy.map((span) => ({ ...span, resourceId: placeId })),
  ])

/** A visit starts and ends on one day, inside the opening hours. */
export const dayOf = (at: Date) => dateOf(at)

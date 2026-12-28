import type { SearchSitters, SitterOffer, SittingServiceDto, SittingServiceInput } from '@contracts/pet-care/sitting'
import { MAX_SITTING_VISITS } from '@contracts/pet-care/sitting'
import { db } from '@/config/database'
import { boxAround, metersBetween } from '@/core/location/geo'
import type { PetSittingService, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { plusMinutes } from './days'
import { features } from './features'
import { holdsSlot } from './pet-care.flow'
import { visible } from './providers.service'
import { getSettings } from './settings.service'
import { meet, meetsItself, visitPrice, visitTimes, type Times } from './sitting.rules'
import { serviceDto, sitterCard } from './sitting.view'
import { mostAtOnce } from './slots'

/** What sitters offer, who is free, and the times they are taken. */

type Tx = Prisma.TransactionClient
const MAX_SERVICES = 20
/** A sitter goes at most this far, as the form of a partner allows it. */
const FAR_KM = 100

/* ---------- What a sitter offers ---------- */

export const listServices = async (providerId: string): Promise<SittingServiceDto[]> =>
  (await db.petSittingService.findMany({ where: { providerId }, orderBy: { createdAt: 'asc' } })).map(serviceDto)

/** Sittings that were asked for keep their price and their times. */
export async function saveService(providerId: string, id: string | null, input: SittingServiceInput) {
  const provider = await db.petProvider.findUniqueOrThrow({ where: { id: providerId } })
  if (!provider.works.includes('sitting')) throw ApiError.conflict('Add pet sitting to your work first.', 'NOT_A_SITTER')
  if (input.species.some((one) => !provider.species.includes(one))) throw ApiError.validation({ species: 'Choose animals you work with. You can change them in your profile.' })
  if (id && !(await db.petSittingService.count({ where: { id, providerId } }))) throw ApiError.notFound('Service')
  if (!id && (await db.petSittingService.count({ where: { providerId } })) >= MAX_SERVICES) throw ApiError.conflict('You have too many services.', 'TOO_MANY_SERVICES')
  const data = { ...input, minutes: input.kind === 'visit' ? input.minutes : null }
  return serviceDto(id ? await db.petSittingService.update({ where: { id }, data }) : await db.petSittingService.create({ data: { ...data, providerId } }))
}

/* ---------- Times ---------- */

/** All visits of this choice, or the reason why they cannot be. */
export function timesFor(service: Pick<PetSittingService, 'kind' | 'minutes' | 'from' | 'to'>, { days, times }: { days: readonly string[]; times: readonly string[] }) {
  if ((service.kind === 'visit') !== times.length > 0) throw ApiError.validation({ times: 'Choose when the sitter should come.' })
  const visits = visitTimes(service, days, times)
  if (visits.length > MAX_SITTING_VISITS) throw ApiError.validation({ days: `At most ${MAX_SITTING_VISITS} visits.` })
  if (meetsItself(visits)) throw ApiError.validation({ times: `A visit takes ${service.minutes} minutes. Choose times that are further apart.` })
  return visits
}

const range = (times: readonly Times[]) => ({ from: times[0]!.startsAt, to: times.reduce((last, { endsAt }) => (endsAt > last ? endsAt : last), times[0]!.endsAt) })
/** The visits these sitters have between two times. A request that waits for its answer holds its times too. */
const taken = (client: Tx, providerIds: string[], from: Date, to: Date) =>
  client.petSittingVisit.findMany({
    where: { providerId: { in: providerIds }, state: { in: ['planned', 'going_on'] }, startsAt: { lt: to }, endsAt: { gt: from } }, select: { providerId: true, startsAt: true, endsAt: true },
  })
export const busy = async (client: Tx, providerId: string, from: Date, to: Date) => (await taken(client, [providerId], from, to)).map(({ startsAt, endsAt }) => ({ startsAt, endsAt }))

/** Sitters without another visit at these times. */
export async function freeAmong(providerIds: string[], times: readonly Times[]) {
  if (!providerIds.length || !times.length) return new Set(providerIds)
  const { from, to } = range(times)
  const visits = await taken(db, providerIds, from, to)
  return new Set(providerIds.filter((id) => !visits.some((visit) => visit.providerId === id && times.some((time) => meet(time, visit)))))
}

/** One sitting of a sitter at a time, so two owners never get the same hour. Other work counts as far as the business has people for it. */
export async function ensureFree(tx: Tx, providerId: string, times: readonly Times[]) {
  await tx.$queryRaw`SELECT id FROM pet_providers WHERE id = ${providerId}::uuid FOR UPDATE`
  const { from, to } = range(times)
  const own = await busy(tx, providerId, from, to)
  const [{ capacity }, bookings, others] = await Promise.all([
    tx.petProvider.findUniqueOrThrow({ where: { id: providerId } }),
    tx.petBooking.findMany({ where: { providerId, startsAt: { lt: to }, endsAt: { gt: from }, order: { status: { in: [...holdsSlot] } } }, select: { startsAt: true, endsAt: true } }),
    Promise.all(features.filter(({ id }) => id !== 'sitting').map((feature) => feature.busy?.(tx, providerId, from, to) ?? [])),
  ])
  const elsewhere = [...bookings, ...others.flat()]
  if (times.some((time) => own.some((visit) => meet(time, visit)) || (elsewhere.some((one) => meet(time, one)) && mostAtOnce(elsewhere, time.startsAt, time.endsAt) >= capacity))) {
    throw ApiError.conflict('This sitter is no longer free at these times. Please choose another one.', 'NOT_FREE')
  }
}

/* ---------- Finding a sitter ---------- */

/** Who comes to this place, takes these pets, and is free at every time. The nearest first. */
export async function search(customerId: string, { kind, days, times, petIds, location }: SearchSitters): Promise<SitterOffer[]> {
  const [pets, rows, { sitting: settings }] = await Promise.all([
    db.petProfile.findMany({ where: { id: { in: petIds }, ownerId: customerId, isArchived: false } }),
    db.petProvider.findMany({
      where: { AND: [visible(), { isAccepting: true, works: { has: 'sitting' } }, boxAround(location, FAR_KM)] }, include: { sittingServices: { where: { isActive: true, kind } } }, take: 500,
    }),
    getSettings(),
  ])
  if (pets.length !== petIds.length) throw ApiError.notFound('Pet')
  const soon = plusMinutes(new Date(), 120)
  const possible = rows
    .map((row) => ({ row, meters: metersBetween(row, location) }))
    .filter(({ row, meters }) => meters <= row.homeRadiusKm * 1000 && pets.every(({ species }) => row.species.includes(species)))
    .flatMap(({ row, meters }) => row.sittingServices.map((service) => ({ row, meters, service, visits: visitTimes(service, days, times) })))
    .filter(({ service, visits }) => pets.length <= service.maxPets && pets.every(({ species }) => service.species.includes(species)) && !meetsItself(visits) && visits.length > 0 &&
      visits.length <= MAX_SITTING_VISITS && visits[0]!.startsAt >= soon)
  if (!possible.length) return []
  const span = { from: new Date(Math.min(...possible.map(({ visits }) => range(visits).from.getTime()))), to: new Date(Math.max(...possible.map(({ visits }) => range(visits).to.getTime()))) }
  const others = await taken(db, [...new Set(possible.map(({ row }) => row.id))], span.from, span.to)
  return possible
    .filter(({ row, visits }) => !others.some((other) => other.providerId === row.id && visits.some((visit) => meet(visit, other))))
    .sort((a, b) => a.meters - b.meters)
    .slice(0, 60)
    .map(({ row, meters, service, visits }) => {
      const visitPaise = visitPrice(service, pets.length)
      return {
        sitter: sitterCard(row, meters), service: serviceDto(service),
        quote: { visits: visits.length, visitPaise, totalPaise: visitPaise * visits.length, freeCancelDays: settings.freeCancelDays },
      }
    })
}

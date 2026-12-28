import type { z } from 'zod'
import {
  needsVet, workOf, type browseProvidersSchema, type emergencySchema, type PetDto, type Place, type ProviderDto, type ProviderPage, type QuoteBooking,
  type ServiceType, type slotsQuerySchema,
} from '@contracts/pet-care'
import { db } from '@/config/database'
import { boxAround, metersBetween, type Point } from '@/core/location/geo'
import type { PetProvider, PetProviderHour, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, momentOf, plusMinutes, today } from './days'
import { features } from './features'
import { holdsSlot } from './pet-care.flow'
import * as pets from './pets.service'
import { cheapest, quoteFor } from './prices'
import { visible } from './providers.service'
import { latestReviews } from './reviews.service'
import { hoursOf, serviceDto, withPrices, type ServiceRow } from './services.service'
import { getSettings } from './settings.service'
import { freeSlots, isOpenAt } from './slots'

/** What a customer finds, and what it would cost. */

const NEAR_KM = 50
const EMERGENCY_KM = 100
/** Nobody can be asked for a time that starts sooner than this. */
export const LEAD_MINUTES = 30

const parts = { hours: true, services: { where: { isActive: true }, include: withPrices } } satisfies Prisma.PetProviderInclude
type Row = PetProvider & { hours: PetProviderHour[]; services: ServiceRow[] }

const kmTo = (row: PetProvider, from: Point | null) => (from ? Math.round(metersBetween(row, from) / 100) / 10 : null)
export const ratingOf = ({ ratingSum, ratingCount }: Pick<PetProvider, 'ratingSum' | 'ratingCount'>) =>
  ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0

function providerDto(row: Row, from: Point | null, species: string | undefined, now: Date): ProviderDto {
  const hours = hoursOf(row)
  const isVet = needsVet(row.works)
  return {
    id: row.id,
    works: row.works as ProviderDto['works'],
    name: row.name,
    about: row.about,
    image: row.image,
    photos: row.photos,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    location: { latitude: row.latitude, longitude: row.longitude },
    species: row.species as ProviderDto['species'],
    concerns: row.concerns as ProviderDto['concerns'],
    languages: row.languages,
    registration: isVet ? { vetName: row.vetName, number: row.registrationNumber } : null,
    homeRadiusKm: row.homeRadiusKm,
    takesAggressive: row.takesAggressive,
    emergencyPhone: row.emergencyPhone,
    isOpenNow: isOpenAt(hours, ['center', 'home'], now),
    takesEmergenciesNow: row.emergencyPhone !== '' && isOpenAt(hours, ['emergency'], now),
    visitFeePaise: row.visitFeePaise,
    // A lesson has no price of its own: it comes with a plan.
    fromPaise: cheapest(row.services.filter(({ isAddOn, serviceType }) => !isAddOn && serviceType !== 'lesson').flatMap((service) => serviceDto(service).prices), species),
    rating: ratingOf(row),
    ratingCount: row.ratingCount,
    distanceKm: kmTo(row, from),
  }
}

const nearestFirst = (a: ProviderDto, b: ProviderDto) => (a.distanceKm ?? 0) - (b.distanceKm ?? 0) || b.rating - a.rating

export async function browse(query: z.infer<typeof browseProvidersSchema>) {
  const { latitude, longitude, work, species, concern, serviceType, atHome, search, maxKm = NEAR_KM } = query
  const from = latitude !== undefined && longitude !== undefined ? { latitude, longitude } : null
  const rows = await db.petProvider.findMany({
    where: { AND: [visible(), { isAccepting: true, works: { has: work } }, ...(species ? [{ species: { has: species } }] : []), ...(from ? [boxAround(from, maxKm)] : [])] },
    include: parts, take: 500,
  })
  const now = new Date()
  const words = search.toLowerCase()
  return rows
    .map((row) => {
      // Someone who is a vet and a groomer has the prices of the work that was asked for.
      const services = row.services.filter((service) => workOf[service.serviceType as keyof typeof workOf] === work)
      return { row, services, provider: providerDto({ ...row, services }, from, species, now) }
    })
    .filter(({ row, services, provider }) => {
      const km = provider.distanceKm
      if (km !== null && km > maxKm) return false
      if (concern && !row.concerns.includes(concern)) return false
      if (serviceType && !services.some((service) => service.serviceType === serviceType)) return false
      if (atHome && !(row.homeRadiusKm > 0 && (km === null || km <= row.homeRadiusKm) && services.some(({ places }) => places.some((place) => place !== 'center')))) return false
      return !words || `${row.name} ${row.vetName} ${row.area} ${row.city}`.toLowerCase().includes(words)
    })
    .map(({ provider }) => provider)
    .sort(nearestFirst)
    .slice(0, 100)
}

/** Clinics that take emergencies at this moment. They are called, not booked, so their switch for bookings does not count. */
export async function emergency({ latitude, longitude, species }: z.infer<typeof emergencySchema>) {
  const from = { latitude, longitude }
  const rows = await db.petProvider.findMany({
    where: { AND: [visible(), { works: { has: 'veterinary' } }, { species: { has: species } }, boxAround(from, EMERGENCY_KM)] }, include: parts, take: 500,
  })
  const now = new Date()
  return rows.map((row) => providerDto(row, from, species, now)).filter(({ takesEmergenciesNow }) => takesEmergenciesNow).sort(nearestFirst).slice(0, 30)
}

/** A provider that can be booked now. Checked at each step, so one whose registration ended today is gone today. */
async function openProvider(id: string) {
  const row = await db.petProvider.findFirst({ where: { AND: [{ id }, visible()] }, include: parts })
  if (!row) throw ApiError.notFound('Partner')
  return row
}

export async function providerPage(id: string): Promise<ProviderPage> {
  const row = await openProvider(id)
  return {
    provider: providerDto(row, null, undefined, new Date()),
    // Nothing can be booked while the partner takes no requests.
    services: row.isAccepting ? row.services.map(serviceDto) : [],
    reviews: await latestReviews(id),
  }
}

/* ---------- Prices and times ---------- */

export function checkTemper(pet: Pick<PetDto, 'name' | 'temperament'>, provider: Pick<PetProvider, 'takesAggressive'>) {
  if (pet.temperament === 'aggressive' && !provider.takesAggressive) {
    throw ApiError.conflict(`${pet.name} needs a trainer with experience of aggressive animals. Please choose one of those.`, 'NEEDS_SPECIALIST')
  }
}

export type Chosen = { provider: Row; service: ServiceRow; addOns: ServiceRow[]; pet: PetDto; quote: NonNullable<ReturnType<typeof quoteFor>> }

/** Checks that this pet can have these services there, and says what they cost. `isPaid`: a lesson of a plan, which a full trainer still gives. */
export async function choose(customerId: string, providerId: string, { petId, serviceId, addOnIds, place }: QuoteBooking, isPaid = false): Promise<Chosen> {
  const [provider, pet, { freeCancelHours }] = await Promise.all([openProvider(providerId), pets.get(customerId, petId), getSettings()])
  if (!provider.isAccepting && !isPaid) throw ApiError.conflict('This partner takes no new bookings right now.', 'NOT_ACCEPTING')
  if (!provider.species.includes(pet.species)) throw ApiError.validation({ petId: 'This partner does not work with such an animal.' })
  const service = provider.services.find(({ id, isAddOn }) => id === serviceId && !isAddOn)
  if (!service || !service.places.includes(place)) throw ApiError.validation({ serviceId: 'This service cannot be booked there any more.' })
  if (workOf[service.serviceType as ServiceType] === 'training') checkTemper(pet, provider)
  const addOns = [...new Set(addOnIds)].map((id) => provider.services.find((one) => one.id === id && one.isAddOn && one.places.includes(place)))
  if (addOns.some((one) => !one)) throw ApiError.validation({ addOnIds: 'One of the extras cannot be booked there any more.' })
  const extras = addOns as ServiceRow[]
  const quote = quoteFor({
    service: serviceDto(service), addOns: extras.map(serviceDto), pet, place, homeFeePaise: provider.homeFeePaise, visitFeePaise: provider.visitFeePaise, freeCancelHours,
  })
  if (!quote) throw ApiError.validation({ serviceId: `This is not done for ${pet.name}. Choose another service.` })
  return { provider, service, addOns: extras, pet, quote }
}

export const quote = async (customerId: string, providerId: string, input: QuoteBooking) => (await choose(customerId, providerId, input)).quote

type When = { day: string; place: Place; minutes: number }

/** Reads the hours and bookings through `client`, so a booking can ask again while it holds the lock. */
export async function slotsOn(client: Prisma.TransactionClient, providerId: string, { day, place, minutes }: When) {
  const { bookAheadDays } = await getSettings()
  if (day < today() || day > addDays(today(), bookAheadDays)) return []
  const provider = await client.petProvider.findUniqueOrThrow({ where: { id: providerId }, include: { hours: true } })
  const [from, to] = [momentOf(day, '00:00'), momentOf(day, '24:00')]
  const bookings = await client.petBooking.findMany({
    where: { providerId, startsAt: { lt: to }, endsAt: { gt: from }, order: { status: { in: [...holdsSlot] } } }, select: { startsAt: true, endsAt: true },
  })
  const busy = [...bookings, ...(await Promise.all(features.map((feature) => feature.busy?.(client, providerId, from, to) ?? []))).flat()]
  return freeSlots({ hours: hoursOf(provider), day, place, minutes, capacity: provider.capacity, busy, earliest: plusMinutes(new Date(), LEAD_MINUTES) })
}

export async function slots(providerId: string, when: z.infer<typeof slotsQuerySchema>) {
  await openProvider(providerId)
  return (await slotsOn(db, providerId, when)).map((at) => at.toISOString())
}

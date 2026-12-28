import { workOf, type ServiceDto, type ServicePrice, type Size, type Species } from '@contracts/pet-care'
import type { Hours, OpenTime, OwnedServiceDto, ServiceInput } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import type { PetProvider, PetProviderHour, PetService, PetServicePrice } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dateOf, dayOf } from './days'
import { priceFor } from './prices'

const MAX_SERVICES = 60

export const withPrices = { prices: true } as const
export type ServiceRow = PetService & { prices: PetServicePrice[] }

export const serviceDto = (row: ServiceRow): ServiceDto => ({
  id: row.id,
  type: row.serviceType as ServiceDto['type'],
  name: row.name,
  about: row.about,
  places: row.places as ServiceDto['places'],
  isAddOn: row.isAddOn,
  needsVaccination: row.needsVaccination,
  prices: row.prices.map(({ species, size, pricePaise, minutes }) => ({ species, size, pricePaise, minutes }) as ServicePrice),
})
const ownedDto = (row: ServiceRow): OwnedServiceDto => ({ ...serviceDto(row), isActive: row.isActive })

/* ---------- Services of a partner ---------- */

export const listServices = async (providerId: string) =>
  (await db.petService.findMany({ where: { providerId }, include: withPrices, orderBy: { createdAt: 'asc' } })).map(ownedDto)

const animalOf = ({ species, size }: { species: string; size: string }) => ({ species: species as Species, size: size as Size })

/** Owners have paid for lessons with this service, and a finished assessment stays one. */
async function checkPlans(providerId: string, id: string, { type, prices, isActive }: Pick<ServiceInput, 'type' | 'prices' | 'isActive'>) {
  const before = await db.petService.findFirst({ where: { id, providerId } })
  const isTraining = [before?.serviceType, type].some((one) => one && workOf[one as ServiceDto['type']] === 'training')
  if (!before || !isTraining) return
  if (before.serviceType !== type && (await db.petBooking.count({ where: { serviceId: id } }))) {
    throw ApiError.validation({ type: 'This service was already booked. Add a new one for the other kind.' })
  }
  const plans = await db.petTrainingPlan.findMany({
    where: { lessonServiceId: id, status: { in: ['offered', 'accepted'] } }, include: { pet: true, pack: { include: { order: true } } }, take: 500,
  })
  const open = plans.filter(({ pack }) => !pack || ['awaiting_payment', 'active'].includes(pack.order.status))
  if (open.length && (!isActive || before.serviceType !== type)) throw ApiError.conflict('An open training plan has lessons of this service. Finish it or take it back first.', 'PLAN_OPEN')
  const missing = open.find(({ pet }) => !priceFor(prices, animalOf(pet)))
  if (missing) throw ApiError.validation({ prices: `Keep a price for ${missing.pet.name}: its training plan has lessons of this service.` })
}

/** With an id it changes that service. Bookings copy the price, so the ones already made stay as they are. */
export async function saveService(providerId: string, id: string | null, { prices, type, ...input }: ServiceInput) {
  const provider = await db.petProvider.findUniqueOrThrow({ where: { id: providerId } })
  if (!provider.works.includes(workOf[type])) throw ApiError.validation({ type: 'Add this work to your details first.' })
  if (prices.some(({ species }) => !provider.species.includes(species))) {
    throw ApiError.validation({ prices: 'Add this animal to your details first.' })
  }
  if (workOf[type] === 'training' && input.isAddOn) throw ApiError.validation({ isAddOn: 'An assessment or a lesson is booked by itself.' })
  if (id) await checkPlans(providerId, id, { type, prices, isActive: input.isActive })
  const data = { ...input, serviceType: type }
  const saved = await db.$transaction(async (tx) => {
    if (id) {
      const { count } = await tx.petService.updateMany({ where: { id, providerId }, data })
      if (!count) throw ApiError.notFound('Service')
      await tx.petServicePrice.deleteMany({ where: { serviceId: id } })
    } else if ((await tx.petService.count({ where: { providerId } })) >= MAX_SERVICES) {
      throw ApiError.conflict('You have too many services. Change one you no longer use.', 'TOO_MANY_SERVICES')
    }
    const serviceId = id ?? (await tx.petService.create({ data: { ...data, providerId } })).id
    await tx.petServicePrice.createMany({ data: prices.map((price) => ({ ...price, serviceId })) })
    return tx.petService.findUniqueOrThrow({ where: { id: serviceId }, include: withPrices })
  })
  return ownedDto(saved)
}

/* ---------- Hours ---------- */

export const hoursOf = ({ closedDays, hours }: Pick<PetProvider, 'closedDays'> & { hours: PetProviderHour[] }): Hours => ({
  week: hours
    .map(({ weekday, kind, opensAt, closesAt }) => ({ weekday, kind: kind as OpenTime['kind'], from: opensAt, to: closesAt }))
    .sort((a, b) => a.weekday - b.weekday || a.from.localeCompare(b.from)),
  closedDays: closedDays.map((day) => dayOf(day)!).sort(),
})

export const getHours = async (id: string) => hoursOf(await db.petProvider.findUniqueOrThrow({ where: { id }, include: { hours: true } }))

/** Replaces the whole week. Bookings that were already made stay. */
export async function saveHours(id: string, { week, closedDays }: Hours) {
  await db.$transaction(async (tx) => {
    await tx.petProvider.update({ where: { id }, data: { closedDays: closedDays.map((day) => dateOf(day)!) } })
    await tx.petProviderHour.deleteMany({ where: { providerId: id } })
    await tx.petProviderHour.createMany({
      data: week.map(({ weekday, kind, from, to }) => ({ providerId: id, weekday, kind, opensAt: from, closesAt: to })),
    })
  })
  return getHours(id)
}

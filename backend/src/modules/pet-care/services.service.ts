import { workOf, type ServiceDto, type ServicePrice } from '@contracts/pet-care'
import type { Hours, OpenTime, OwnedServiceDto, ServiceInput } from '@contracts/pet-care/partner'
import { db } from '@/config/database'
import type { PetProvider, PetProviderHour, PetService, PetServicePrice } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dateOf, dayOf } from './days'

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

/** With an id it changes that service. Bookings copy the price, so the ones already made stay as they are. */
export async function saveService(providerId: string, id: string | null, { prices, type, ...input }: ServiceInput) {
  const provider = await db.petProvider.findUniqueOrThrow({ where: { id: providerId } })
  if (!provider.works.includes(workOf[type])) throw ApiError.validation({ type: 'Add this work to your details first.' })
  if (prices.some(({ species }) => !provider.species.includes(species))) {
    throw ApiError.validation({ prices: 'Add this animal to your details first.' })
  }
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

import type { Species } from '@contracts/pet-care'
import { CALENDAR_DAYS, neededVaccines, WEEK, type SearchStays, type SpaceDto, type SpaceInput, type StayCalendar, type StayOffer } from '@contracts/pet-care/stays'
import { db } from '@/config/database'
import { boxAround, metersBetween } from '@/core/location/geo'
import type { PetSpace, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, dateOf, dayOf, today } from './days'
import { ratingOf } from './discover.service'
import { holdsSpace, inCare } from './pet-care.flow'
import * as pets from './pets.service'
import { visible } from './providers.service'
import { getSettings } from './settings.service'
import { freeFrom, freeSpaces, missingVaccines, nightsOf } from './stays.rules'

/** The spaces of a partner, and what is free in them. */

const MAX_SPACES = 50
/** A stay is asked for at most this long before it starts. */
export const AHEAD_DAYS = 180

export const spaceDto = (row: PetSpace): SpaceDto => ({
  id: row.id,
  kind: row.kind as SpaceDto['kind'],
  name: row.name,
  about: row.about,
  photos: row.photos,
  species: row.species as SpaceDto['species'],
  sizes: row.sizes as SpaceDto['sizes'],
  count: row.count,
  pricePaise: row.pricePaise,
  vaccines: row.vaccines as SpaceDto['vaccines'],
  opensAt: row.opensAt,
  closesAt: row.closesAt,
  lateFeePaise: row.lateFeePaise,
  isActive: row.isActive,
})

/* ---------- The partner ---------- */

export const listSpaces = async (providerId: string) =>
  (await db.petSpace.findMany({ where: { providerId }, orderBy: { createdAt: 'asc' } })).map(spaceDto)

/** With an id it changes that space. Stays copy the price, so the ones already asked for stay as they are. */
export async function saveSpace(providerId: string, id: string | null, input: SpaceInput) {
  const provider = await db.petProvider.findUniqueOrThrow({ where: { id: providerId } })
  if (!provider.works.includes(input.kind)) throw ApiError.validation({ kind: 'Add this work to your details first.' })
  if (input.species.some((one) => !provider.species.includes(one))) throw ApiError.validation({ species: 'Add this animal to your details first.' })
  if (id) {
    const space = await db.petSpace.findFirst({ where: { id, providerId } })
    if (!space) throw ApiError.notFound('Space')
    if (space.kind !== input.kind) throw ApiError.validation({ kind: 'Add a new space for this.' })
    await db.petSpace.update({ where: { id }, data: input })
    return spaceDto(await db.petSpace.findUniqueOrThrow({ where: { id } }))
  }
  if ((await db.petSpace.count({ where: { providerId } })) >= MAX_SPACES) throw ApiError.conflict('You have too many spaces.', 'TOO_MANY_SPACES')
  return spaceDto(await db.petSpace.create({ data: { ...input, providerId } }))
}

/* ---------- What is free ---------- */

type Client = Prisma.TransactionClient
type Days = { firstDay: string; lastDay: string }

/** Reads through `client`, so a request can ask again while it holds the lock. */
async function staysIn(client: Client, spaceIds: string[], { firstDay, lastDay: last }: Days) {
  const lastDay = freeFrom(firstDay, last)
  const rows = await client.petStay.findMany({
    where: {
      spaceId: { in: spaceIds }, firstDay: { lt: dateOf(lastDay)! }, returnedAt: null,
      // One that is over by the days may still be there.
      OR: [{ OR: [{ lastDay: { gt: dateOf(firstDay)! } }, { firstDay: { gte: dateOf(firstDay)! } }], order: { status: { in: [...holdsSpace] } } }, { order: { status: { in: [...inCare] } } }],
    },
    select: { spaceId: true, firstDay: true, lastDay: true, checkedInAt: true },
  })
  return rows.map((row) => ({ spaceId: row.spaceId, firstDay: dayOf(row.firstDay)!, lastDay: freeFrom(dayOf(row.firstDay)!, dayOf(row.lastDay)!), isHere: row.checkedInAt !== null }))
}

export async function freeIn(client: Client, space: Pick<PetSpace, 'id' | 'count'>, days: Days) {
  return freeSpaces(space.count, await staysIn(client, [space.id], days), { ...days, lastDay: freeFrom(days.firstDay, days.lastDay) })
}

export async function calendar(providerId: string, from: string): Promise<StayCalendar> {
  const days = Array.from({ length: CALENDAR_DAYS }, (_, i) => addDays(from, i))
  const spaces = await db.petSpace.findMany({ where: { providerId, isActive: true }, orderBy: { createdAt: 'asc' } })
  const stays = await staysIn(db, spaces.map(({ id }) => id), { firstDay: from, lastDay: addDays(from, CALENDAR_DAYS) })
  return {
    days,
    spaces: spaces.map(({ id, kind, name, count }) => {
      const own = stays.filter(({ spaceId }) => spaceId === id)
      return { id, kind: kind as SpaceDto['kind'], name, count, free: days.map((day) => freeSpaces(count, own, { firstDay: day, lastDay: addDays(day, 1) })) }
    }),
  }
}

/* ---------- The customer ---------- */

export function checkDays({ firstDay }: Days) {
  if (firstDay <= today()) throw ApiError.validation({ firstDay: 'Choose a day from tomorrow on.' })
  if (firstDay > addDays(today(), AHEAD_DAYS)) throw ApiError.validation({ firstDay: `Choose a day in the next ${AHEAD_DAYS} days.` })
}

export const fits = (space: PetSpace, pet: { species: string; size: string }) => space.species.includes(pet.species) && space.sizes.includes(pet.size)

export async function missingFor(petId: string, space: PetSpace, animal: Species, { firstDay, lastDay }: Days) {
  const given = await db.petHealthRecord.findMany({ where: { petId, kind: 'vaccination' }, select: { vaccine: true, validUntil: true } })
  return missingVaccines(
    given.map(({ vaccine, validUntil }) => ({ vaccine, validUntil: dayOf(validUntil) })), neededVaccines(animal, space.vaccines as SpaceDto['vaccines']), freeFrom(firstDay, lastDay)
  )
}

/** Spaces that fit this pet and are free in every night, nearest first. */
export async function search(customerId: string, query: SearchStays): Promise<StayOffer[]> {
  const { petId, kind, firstDay, lastDay, latitude, longitude, maxKm } = query
  const days = { firstDay, lastDay }
  checkDays(days)
  const [pet, { stayFreeCancelDays: freeCancelDays }] = await Promise.all([petId ? pets.get(customerId, petId) : null, getSettings()])
  const from = latitude !== undefined && longitude !== undefined ? { latitude, longitude } : null
  const providers = await db.petProvider.findMany({
    where: { AND: [visible(), { isAccepting: true, works: { has: kind }, ...(pet ? { species: { has: pet.species } } : {}) }, ...(from ? [boxAround(from, maxKm)] : [])] }, take: 500,
  })
  const spaces = (await db.petSpace.findMany({ where: { providerId: { in: providers.map(({ id }) => id) }, kind, isActive: true } })).filter((space) => !pet || fits(space, pet))
  const stays = await staysIn(db, spaces.map(({ id }) => id), days)
  const trials = kind === 'daycare' && pet ? await db.petTrial.findMany({ where: { petId: pet.id } }) : []
  const nights = nightsOf(firstDay, lastDay)
  const offers: StayOffer[] = []
  for (const row of spaces) {
    const provider = providers.find(({ id }) => id === row.providerId)!
    const distanceKm = from ? Math.round(metersBetween(provider, from) / 100) / 10 : null
    const free = freeSpaces(row.count, stays.filter(({ spaceId }) => spaceId === row.id), { firstDay, lastDay: freeFrom(firstDay, lastDay) })
    if (!free || (distanceKm !== null && distanceKm > maxKm)) continue
    const { id, name, about, image, photos, area, city, ratingCount } = provider
    const trial = trials.find(({ providerId }) => providerId === id)?.result
    // This daycare has seen the pet and cannot take it.
    if (trial === 'failed') continue
    offers.push({
      provider: { id, name, about, image, photos, area, city, rating: ratingOf(provider), ratingCount, distanceKm },
      space: spaceDto(row),
      quote: {
        nights, free, freeCancelDays, isTrial: kind === 'daycare' && !trial,
        totalPaise: nights * row.pricePaise,
        firstPaise: Math.min(nights, WEEK) * row.pricePaise,
        missingVaccines: pet ? await missingFor(pet.id, row, pet.species, days) : [],
      },
    })
  }
  return offers.sort((a, b) => (a.provider.distanceKm ?? 0) - (b.provider.distanceKm ?? 0) || a.quote.totalPaise - b.quote.totalPaise).slice(0, 100)
}

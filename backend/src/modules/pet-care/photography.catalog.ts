import type { z } from 'zod'
import type { Species } from '@contracts/pet-care'
import type { findShootsSchema, PhotographerCard, PhotographerPage, PortfolioDto, PortfolioInput, ShootPackage, ShootPackageInput } from '@contracts/pet-care/photography'
import { db } from '@/config/database'
import { boxAround, metersBetween } from '@/core/location/geo'
import type { PetPortfolioPhoto, PetProvider, PetShootPackage, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { addDays, momentOf, plusMinutes, today } from './days'
import { LEAD_MINUTES, ratingOf } from './discover.service'
import { features } from './features'
import { unpublishPhoto } from './files'
import { holdsSlot } from './pet-care.flow'
import * as pets from './pets.service'
import { visible } from './providers.service'
import { latestReviews } from './reviews.service'
import { hoursOf } from './services.service'
import { getSettings } from './settings.service'
import { freeSlots } from './slots'

/** What photographers offer, their past work, and how customers find them. */

const MAX_PACKAGES = 30
const MAX_PORTFOLIO = 60
/** A studio or a meeting point further away than this is not shown. */
const NEAR_KM = 50
const PHOTOS_ON_CARD = 6

export const packageDto = (row: PetShootPackage): ShootPackage => ({
  id: row.id, name: row.name, about: row.about, style: row.style as ShootPackage['style'], place: row.place as ShootPackage['place'], meetingPoint: row.meetingPoint, minutes: row.minutes,
  maxAnimals: row.maxAnimals, maxPeople: row.maxPeople, photos: row.photos, deliveryDays: row.deliveryDays, pricePaise: row.pricePaise, extraPhotoPaise: row.extraPhotoPaise, isActive: row.isActive,
})
/** What a session keeps of its package. */
export const agreed = ({ name, about, style, place, meetingPoint, minutes, maxAnimals, maxPeople, photos, deliveryDays, pricePaise, extraPhotoPaise }: PetShootPackage) =>
  ({ name, about, style, place, meetingPoint, minutes, maxAnimals, maxPeople, photos, deliveryDays, pricePaise, extraPhotoPaise })
/** Home and outdoors have the hours of visits at home. */
const hoursFor = (place: string) => (place === 'studio' ? 'center' : 'home')

/** Sessions that take time of the photographer: from the request until the pictures are taken. `except` is the one that gets a new time. */
export const busyShoots = (client: Prisma.TransactionClient, providerId: string, from: Date, to: Date, except?: string) =>
  client.petShoot.findMany({
    where: { providerId, ...(except ? { orderId: { not: except } } : {}), startsAt: { lt: to }, endsAt: { gt: from }, shotAt: null, order: { status: { in: ['requested', 'confirmed', 'checked_in'] } } },
    select: { startsAt: true, endsAt: true },
  })
/** `except`: the session itself never stands in the way of its own new time. `earliest`: without it a new time needs the usual notice. */
export type NewTime = { except?: string; earliest?: Date }
/** Free starts on one day, as discover.service.ts finds them for the other work. A salon may serve several pets at once, but there is never more than one session. */
export async function freeStarts(client: Prisma.TransactionClient, providerId: string, place: string, day: string, minutes: number, { except, earliest }: NewTime = {}) {
  const { bookAheadDays } = await getSettings()
  if (day < today() || day > addDays(today(), bookAheadDays)) return []
  const provider = await client.petProvider.findUniqueOrThrow({ where: { id: providerId }, include: { hours: true } })
  const [from, to] = [momentOf(day, '00:00'), momentOf(day, '24:00')]
  const [bookings, taken, ...others] = await Promise.all([
    client.petBooking.findMany({ where: { providerId, startsAt: { lt: to }, endsAt: { gt: from }, order: { status: { in: [...holdsSlot] } } }, select: { startsAt: true, endsAt: true } }),
    busyShoots(client, providerId, from, to, except),
    ...features.map((feature) => (feature.id === 'photography' ? [] : (feature.busy?.(client, providerId, from, to) ?? []))),
  ])
  const starts = freeSlots({
    hours: hoursOf(provider), day, place: hoursFor(place), minutes, capacity: provider.capacity, busy: [...bookings, ...taken, ...others.flat()], earliest: earliest ?? plusMinutes(new Date(), LEAD_MINUTES),
  })
  return starts.filter((at) => !taken.some(({ startsAt, endsAt }) => startsAt < plusMinutes(at, minutes) && endsAt > at))
}

/* ---------- The photographer ---------- */

export const listPackages = async (providerId: string) => (await db.petShootPackage.findMany({ where: { providerId }, orderBy: { createdAt: 'asc' } })).map(packageDto)

/** Sessions that were asked for keep what was agreed. */
export async function savePackage(providerId: string, id: string | null, input: ShootPackageInput) {
  const provider = await db.petProvider.findUniqueOrThrow({ where: { id: providerId } })
  if (!provider.works.includes('photography')) throw ApiError.conflict('Add photography to your work first.', 'NOT_A_PHOTOGRAPHER')
  if (input.place !== 'studio' && !provider.homeRadiusKm) throw ApiError.validation({ place: 'Write in your details how far you go. Without it there are no hours away from your studio.' })
  if (id && !(await db.petShootPackage.count({ where: { id, providerId } }))) throw ApiError.notFound('Package')
  if (!id && (await db.petShootPackage.count({ where: { providerId } })) >= MAX_PACKAGES) throw ApiError.conflict('You have too many packages.', 'TOO_MANY_PACKAGES')
  return packageDto(id ? await db.petShootPackage.update({ where: { id }, data: input }) : await db.petShootPackage.create({ data: { ...input, providerId } }))
}

const portfolioDto = ({ id, photo, place, style, words, orderId }: PetPortfolioPhoto): PortfolioDto =>
  ({ id, photo, place: place as PortfolioDto['place'], style: style as PortfolioDto['style'], words, isFromSession: orderId !== null })
export const listPortfolio = async (providerId: string) =>
  (await db.petPortfolioPhoto.findMany({ where: { providerId }, orderBy: { createdAt: 'desc' }, take: MAX_PORTFOLIO })).map(portfolioDto)

export async function checkPortfolioRoom(providerId: string) {
  if ((await db.petPortfolioPhoto.count({ where: { providerId } })) >= MAX_PORTFOLIO) throw ApiError.conflict(`At most ${MAX_PORTFOLIO} photos. Remove one first.`, 'TOO_MANY_PHOTOS')
}
export async function addToPortfolio(providerId: string, input: PortfolioInput) {
  await checkPortfolioRoom(providerId)
  // A photo of a session is only shown with the permission of its owner, so it is not taken over by its address.
  if (input.photo.includes('/pet-care/shoots/')) throw ApiError.validation({ photo: 'Add a photo of a session from the page of that session.' })
  await db.petPortfolioPhoto.create({ data: { ...input, providerId } })
  return listPortfolio(providerId)
}
export async function removeFromPortfolio(providerId: string, id: string) {
  const row = await db.petPortfolioPhoto.findFirst({ where: { id, providerId } })
  if (!row) throw ApiError.notFound('Photo')
  await db.petPortfolioPhoto.deleteMany({ where: { id, providerId } })
  if (row.orderId) await dropPublic([row.photo])
  return listPortfolio(providerId)
}
/** The same picture may still be shown for another session. */
export async function dropPublic(photos: string[]) {
  const used = await db.petPortfolioPhoto.findMany({ where: { photo: { in: photos } } })
  for (const photo of photos) if (!used.some((one) => one.photo === photo)) await unpublishPhoto(photo)
}

/* ---------- The customer ---------- */

const photographerOf = (row: PetProvider) => ({
  id: row.id, name: row.name, about: row.about, image: row.image, area: row.area, city: row.city, species: row.species as Species[], homeRadiusKm: row.homeRadiusKm,
  rating: ratingOf(row), ratingCount: row.ratingCount,
})
const isPhotographer = { works: { has: 'photography' } }

export async function find(customerId: string, { petId, latitude, longitude, place, style }: z.infer<typeof findShootsSchema>): Promise<PhotographerCard[]> {
  const pet = petId ? await pets.get(customerId, petId) : null
  const from = { latitude, longitude }
  const rows = await db.petProvider.findMany({ where: { AND: [visible(), isPhotographer, { isAccepting: true, ...(pet ? { species: { has: pet.species } } : {}) }, boxAround(from, NEAR_KM)] }, take: 300 })
  const ids = rows.map(({ id }) => id)
  const wanted = { ...(place ? { place } : {}), ...(style ? { style } : {}) }
  const [packages, photos] = await Promise.all([
    db.petShootPackage.findMany({ where: { providerId: { in: ids }, isActive: true, ...wanted }, take: 3000 }),
    db.petPortfolioPhoto.findMany({ where: { providerId: { in: ids }, ...wanted }, orderBy: { createdAt: 'desc' }, take: 1000 }),
  ])
  return rows
    .map((row) => {
      const meters = metersBetween(row, from)
      const offered = packages.filter((one) => one.providerId === row.id && (one.place !== 'home' || meters <= row.homeRadiusKm * 1000))
      return {
        ...photographerOf(row), distanceKm: Math.round(meters / 100) / 10, packages: offered.length, fromPaise: Math.min(...offered.map(({ pricePaise }) => pricePaise)),
        photos: photos.filter((one) => one.providerId === row.id).slice(0, PHOTOS_ON_CARD).map(({ photo }) => photo),
      }
    })
    .filter((one) => one.packages > 0 && one.distanceKm <= NEAR_KM)
    .sort((a, b) => a.distanceKm - b.distanceKm || b.rating - a.rating)
    .slice(0, 100)
}

export async function photographerPage(id: string): Promise<PhotographerPage> {
  const row = await db.petProvider.findFirst({ where: { AND: [{ id }, visible(), isPhotographer] } })
  if (!row) throw ApiError.notFound('Photographer')
  const [packages, portfolio, reviews, { photography, freeCancelHours, bookAheadDays }] = await Promise.all([
    db.petShootPackage.findMany({ where: { providerId: id, isActive: true }, orderBy: { pricePaise: 'asc' } }), listPortfolio(id), latestReviews(id), getSettings(),
  ])
  // Nothing can be booked while the photographer takes no requests.
  return { photographer: photographerOf(row), packages: row.isAccepting ? packages.map(packageDto) : [], portfolio, reviews, terms: { ...photography, freeCancelHours, bookAheadDays } }
}

/** A package that can be booked now, with its photographer. */
export async function openPackage(id: string) {
  const row = await db.petShootPackage.findFirst({ where: { id, isActive: true } })
  const provider = row && (await db.petProvider.findFirst({ where: { AND: [{ id: row.providerId }, visible(), isPhotographer] } }))
  if (!row || !provider) throw ApiError.notFound('Package')
  return { row, provider }
}
export async function packageSlots(id: string, day: string) {
  const { row } = await openPackage(id)
  return (await freeStarts(db, row.providerId, row.place, day, row.minutes)).map((at) => at.toISOString())
}

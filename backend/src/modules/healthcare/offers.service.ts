import { randomUUID } from 'node:crypto'
import type { Decision } from '@contracts/accounts'
import { offerKindNames, offerKinds, type ApprovalStatus, type BrowseOffers, type OfferDto, type OfferInput, type OfferKind, type OwnedOfferDto } from '@contracts/healthcare'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { boxAround, type Point } from '@/core/location/geo'
import type { HealthOffer } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { answerOf, contains, hereOf, placeName, publicPlace, ratingOf, reviewsOf, toPlaceDto, withDoctors, type PlaceRow } from './places.service'

/** Care at home and check-up packages. */

export const publicOffer = { status: 'approved', isActive: true } as const
/** The furthest that care at home can come, and how far a customer looks for a check-up. */
const FAR_KM = 50

const offerFields = (row: HealthOffer) => ({
  id: row.id,
  kind: row.kind as OfferKind,
  name: row.name,
  about: row.about,
  pricePaise: row.pricePaise,
  minutes: row.minutes,
  radiusKm: row.radiusKm,
  tests: row.tests,
  preparation: row.preparation,
  council: row.council,
  registrationNumber: row.registrationNumber,
  ...ratingOf(row),
})
const toOfferDto = (row: HealthOffer & { place: PlaceRow }, here?: Point): OfferDto => ({ ...offerFields(row), place: toPlaceDto(row.place, here) })
const toOwnedOffer = (row: HealthOffer & { place: { name: string } }): OwnedOfferDto => ({
  ...offerFields(row),
  placeId: row.placeId,
  placeName: row.place.name,
  travelMinutes: row.travelMinutes,
  capacity: row.units.length,
  isActive: row.isActive,
  status: row.status as ApprovalStatus,
  rejectionReason: row.rejectionReason,
})

/* ---------- Customer ---------- */

export async function browseOffers(query: BrowseOffers): Promise<OfferDto[]> {
  const { mode, kind, search } = query
  const here = hereOf(query)
  const kinds = offerKinds.filter((one) => (one === 'checkup') === (mode === 'checkup') && (!kind || one === kind))
  const named = search ? kinds.filter((one) => offerKindNames[one].toLowerCase().includes(search.toLowerCase())) : []
  const rows = await db.healthOffer.findMany({
    where: {
      ...publicOffer,
      kind: { in: kinds },
      place: { ...publicPlace, isTakingBookings: true, ...(here ? boxAround(here, FAR_KM) : {}) },
      ...(search ? { OR: [{ name: contains(search) }, { place: { name: contains(search) } }, { kind: { in: named } }, { tests: { has: search } }] } : {}),
    },
    include: { place: { include: withDoctors } },
    orderBy: { pricePaise: 'asc' },
    take: 300,
  })
  return rows
    .map((row) => toOfferDto(row, here))
    // Somebody who does not come to this customer is not shown.
    .filter(({ place, radiusKm }) => place.distanceKm === null || place.distanceKm <= (mode === 'home' ? radiusKm : FAR_KM))
    .sort((a, b) => (a.place.distanceKm ?? 0) - (b.place.distanceKm ?? 0) || a.pricePaise - b.pricePaise)
}

export async function loadOffer(id: string) {
  const row = await db.healthOffer.findFirst({ where: { id, ...publicOffer, place: publicPlace }, include: { place: { include: withDoctors } } })
  if (!row) throw ApiError.notFound('Service')
  return row
}
export const getOffer = async (id: string) => toOfferDto(await loadOffer(id))
export const offerReviews = (offerId: string) => reviewsOf({ offerId, offer: { ...publicOffer, place: publicPlace } })

/* ---------- Partner ---------- */

export const listOffers = async (placeId: string) =>
  (await db.healthOffer.findMany({ where: { placeId }, include: placeName, orderBy: { name: 'asc' } })).map(toOwnedOffer)

/** What the admin checked. A change of it is checked again; a new price is not. */
const checked = ['kind', 'name', 'council', 'registrationNumber'] as const

/** What is already booked keeps its price and time. */
export async function saveOffer(placeId: string, { capacity, ...input }: OfferInput, id?: string) {
  const before = id ? await db.healthOffer.findFirst({ where: { id, placeId } }) : null
  if (id && !before) throw ApiError.notFound('Service')
  const units = [...(before?.units ?? []), ...Array.from({ length: capacity }, () => randomUUID())].slice(0, capacity)
  const data = { ...input, units }
  if (!before) return toOwnedOffer(await db.healthOffer.create({ data: { placeId, ...data }, include: placeName }))
  const isAgain = before.status === 'rejected' || checked.some((key) => before[key] !== input[key]) || input.tests.some((test) => !before.tests.includes(test))
  return toOwnedOffer(
    await db.healthOffer.update({ where: { id: before.id }, data: { ...data, ...(isAgain ? { status: 'pending', rejectionReason: '' } : {}) }, include: placeName })
  )
}

/* ---------- Admin ---------- */

export const listAllOffers = async (status?: ApprovalStatus) =>
  (await db.healthOffer.findMany({ where: status ? { status } : {}, include: placeName, orderBy: { createdAt: 'desc' }, take: 500 })).map(toOwnedOffer)

export async function decideOffer(id: string, staffId: string, answer: Decision) {
  const data = answerOf(answer)
  const row = await db.healthOffer.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Service')
  const saved = await db.healthOffer.update({ where: { id }, data, include: placeName })
  // What exactly was checked, because the clinic can change it later.
  await recordAudit(staffId, `healthcare.offer.${answer.decision}`, 'health_offer', id, {
    ...data, kind: row.kind, name: row.name, council: row.council, registrationNumber: row.registrationNumber,
  })
  return toOwnedOffer(saved)
}

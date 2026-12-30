import type { Decision } from '@contracts/accounts'
import type { DayExceptions, WeekHours } from '@contracts/booking'
import type { AmbulanceDto, AmbulanceInput, AmbulanceKind, ApprovalStatus, Near, OwnedAmbulanceDto } from '@contracts/healthcare'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { dateOf, openOn } from '@/core/booking/hours'
import { boxAround, metersBetween } from '@/core/location/geo'
import type { HealthAmbulance, HealthPlace } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { answerOf, hereOf, placeName, publicPlace } from './places.service'

/** Ambulances of clinics and hospitals. The app shows a phone number and books nothing: help must not wait for it. */

/** The largest radius an ambulance can have. */
const FAR_KM = 100

const toOwned = (row: HealthAmbulance & { place: { name: string } }): OwnedAmbulanceDto => ({
  id: row.id,
  kind: row.kind as AmbulanceKind,
  phone: row.phone,
  registrationNumber: row.registrationNumber,
  isDayAndNight: row.isDayAndNight,
  radiusKm: row.radiusKm,
  fareNote: row.fareNote,
  isActive: row.isActive,
  placeName: row.place.name,
  status: row.status as ApprovalStatus,
  rejectionReason: row.rejectionReason,
})

function isOpenNow({ hours, exceptions }: HealthPlace, now = Date.now()) {
  return openOn(dateOf(new Date(now)), hours as WeekHours, exceptions as DayExceptions).some(({ start, end }) => start <= now && now < end)
}

/** Those that can come now first, then the nearest. */
export async function browseAmbulances(query: Near): Promise<AmbulanceDto[]> {
  const here = hereOf(query)
  const rows = await db.healthAmbulance.findMany({
    where: { status: 'approved', isActive: true, place: { ...publicPlace, ...(here ? boxAround(here, FAR_KM) : {}) } },
    include: { place: true },
    take: 500,
  })
  return rows
    .map((row) => ({ row, meters: here ? metersBetween(here, row.place) : null }))
    .filter(({ row, meters }) => meters === null || meters <= row.radiusKm * 1000)
    .map(({ row, meters }) => ({
      id: row.id,
      kind: row.kind as AmbulanceKind,
      phone: row.phone,
      isDayAndNight: row.isDayAndNight,
      isOpenNow: row.isDayAndNight || isOpenNow(row.place),
      fareNote: row.fareNote,
      placeName: row.place.name,
      area: row.place.area || row.place.city,
      distanceKm: meters === null ? null : Math.round(meters / 100) / 10,
    }))
    .sort((a, b) => Number(b.isOpenNow) - Number(a.isOpenNow) || (a.distanceKm ?? 0) - (b.distanceKm ?? 0))
}

export const listAmbulances = async (placeId: string) =>
  (await db.healthAmbulance.findMany({ where: { placeId }, include: placeName, orderBy: { createdAt: 'asc' } })).map(toOwned)

/** What the admin checked. A wrong number could cost a life, so a new one is checked again. */
const checked = ['kind', 'phone', 'registrationNumber'] as const

export async function saveAmbulance(placeId: string, input: AmbulanceInput, id?: string) {
  if (!id) return toOwned(await db.healthAmbulance.create({ data: { placeId, ...input }, include: placeName }))
  const before = await db.healthAmbulance.findFirst({ where: { id, placeId } })
  if (!before) throw ApiError.notFound('Ambulance')
  const isAgain = before.status === 'rejected' || checked.some((key) => before[key] !== input[key])
  return toOwned(
    await db.healthAmbulance.update({ where: { id }, data: { ...input, ...(isAgain ? { status: 'pending', rejectionReason: '' } : {}) }, include: placeName })
  )
}

export const listAllAmbulances = async (status?: ApprovalStatus) =>
  (await db.healthAmbulance.findMany({ where: status ? { status } : {}, include: placeName, orderBy: { createdAt: 'desc' }, take: 500 })).map(toOwned)

export async function decideAmbulance(id: string, staffId: string, answer: Decision) {
  const data = answerOf(answer)
  const row = await db.healthAmbulance.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Ambulance')
  const saved = await db.healthAmbulance.update({ where: { id }, data, include: placeName })
  // What exactly was checked, because the clinic can change it later.
  await recordAudit(staffId, `healthcare.ambulance.${answer.decision}`, 'health_ambulance', id, { ...data, phone: row.phone, registrationNumber: row.registrationNumber })
  return toOwned(saved)
}

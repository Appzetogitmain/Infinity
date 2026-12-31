import type { Decision } from '@contracts/accounts'
import type { DayExceptions, WeekHours } from '@contracts/booking'
import {
  specialties, specialtyNames, type ApprovalStatus, type Browse, type DoctorDto, type DoctorInput, type OwnedDoctorDto, type OwnedPlaceDto,
  type OnlineMode, type PlaceDto, type PlaceInput, type PlaceUpdate, type ReviewDto, type Specialty,
} from '@contracts/healthcare'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { boxAround, metersBetween, type Point } from '@/core/location/geo'
import { Prisma, type HealthDoctor, type HealthPlace } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { onlineModesShown } from './features'
import { needsNewCheck } from './rules'

/** What customers may see: the clinic and the doctor are both checked by an admin and switched on. */
export const publicPlace = { status: 'approved', isActive: true } as const
export const publicDoctor = { status: 'approved', isActive: true } as const
export const withDoctors = { doctors: { where: publicDoctor, select: { specialties: true } } } as const

export type PlaceRow = HealthPlace & { doctors: { specialties: string[] }[] }

export function toPlaceDto(row: PlaceRow, here?: Point): PlaceDto {
  return {
    id: row.id,
    kind: row.kind as PlaceDto['kind'],
    name: row.name,
    about: row.about,
    phone: row.phone,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    location: { latitude: row.latitude, longitude: row.longitude },
    photos: row.photos,
    hours: row.hours as WeekHours,
    isTakingBookings: row.isTakingBookings,
    specialties: specialties.filter((one) => row.doctors.some((doctor) => doctor.specialties.includes(one))),
    distanceKm: here ? Math.round(metersBetween(here, row) / 100) / 10 : null,
  }
}
const toOwnedPlace = (row: PlaceRow): OwnedPlaceDto => ({
  ...toPlaceDto(row),
  registrationNumber: row.registrationNumber,
  exceptions: row.exceptions as DayExceptions,
  autoConfirm: row.autoConfirm,
  isActive: row.isActive,
  status: row.status as ApprovalStatus,
  rejectionReason: row.rejectionReason,
  createdAt: row.createdAt.toISOString(),
})

export const ratingOf = ({ ratingSum, ratingCount }: { ratingSum: number; ratingCount: number }) => ({
  rating: ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0,
  ratingCount,
})

const doctorFields = (row: HealthDoctor) => ({
  id: row.id,
  name: row.name,
  photo: row.photo,
  banner: row.banner,
  specialties: row.specialties as Specialty[],
  qualification: row.qualification,
  council: row.council,
  registrationNumber: row.registrationNumber,
  experienceYears: row.experienceYears,
  languages: row.languages,
  about: row.about,
  feePaise: row.feePaise,
  onlineModes: row.onlineModes as OnlineMode[],
  onlineFeePaise: row.onlineFeePaise,
  minutes: row.minutes,
  ...ratingOf(row),
})
const toDoctorDto = (row: HealthDoctor & { place: PlaceRow }, here?: Point): DoctorDto => ({ ...doctorFields(row), place: toPlaceDto(row.place, here) })
const toOwnedDoctor = (row: HealthDoctor & { place: { name: string } }): OwnedDoctorDto => ({
  ...doctorFields(row),
  placeId: row.placeId,
  placeName: row.place.name,
  hours: row.hours as WeekHours | null,
  exceptions: row.exceptions as DayExceptions,
  isActive: row.isActive,
  status: row.status as ApprovalStatus,
  rejectionReason: row.rejectionReason,
})
export const placeName = { place: { select: { name: true } } } as const

/* ---------- Customer ---------- */

export const hereOf = ({ latitude, longitude }: { latitude?: number | undefined; longitude?: number | undefined }): Point | undefined =>
  latitude !== undefined && longitude !== undefined ? { latitude, longitude } : undefined
/** "dentist" also finds the specialty, not only a name. */
const specialtiesLike = (search: string) => specialties.filter((one) => `${one} ${specialtyNames[one]}`.toLowerCase().includes(search.toLowerCase()))
export const contains = (search: string) => ({ contains: search, mode: 'insensitive' }) as const

export async function browsePlaces(query: Browse): Promise<PlaceDto[]> {
  const { radiusKm, search, specialty, kind } = query
  const here = hereOf(query)
  const rows = await db.healthPlace.findMany({
    where: {
      ...publicPlace,
      ...(kind ? { kind } : {}),
      ...(here ? boxAround(here, radiusKm) : {}),
      doctors: { some: { ...publicDoctor, ...(specialty ? { specialties: { has: specialty } } : {}) } },
      ...(search
        ? { OR: [{ name: contains(search) }, { area: contains(search) }, { doctors: { some: { ...publicDoctor, specialties: { hasSome: specialtiesLike(search) } } } }] }
        : {}),
    },
    include: withDoctors,
    orderBy: { name: 'asc' },
    take: 300,
  })
  return rows
    .map((row) => toPlaceDto(row, here))
    .filter(({ distanceKm }) => distanceKm === null || distanceKm <= radiusKm)
    .sort((a, b) => Number(b.isTakingBookings) - Number(a.isTakingBookings) || (a.distanceKm ?? 0) - (b.distanceKm ?? 0))
}

export async function browseDoctors(query: Browse): Promise<DoctorDto[]> {
  const { radiusKm, search, specialty, kind, online } = query
  const here = hereOf(query)
  const rows = await db.healthDoctor.findMany({
    where: {
      ...publicDoctor,
      place: { ...publicPlace, ...(kind ? { kind } : {}), ...(here && !online ? boxAround(here, radiusKm) : {}) },
      // An online consultation has no distance.
      ...(online ? { onlineModes: { hasSome: await onlineModesShown() } } : {}),
      ...(specialty ? { specialties: { has: specialty } } : {}),
      ...(search
        ? { OR: [{ name: contains(search) }, { place: { name: contains(search) } }, { specialties: { hasSome: specialtiesLike(search) } }] }
        : {}),
    },
    include: { place: { include: withDoctors } },
    orderBy: { name: 'asc' },
    take: 300,
  })
  return rows
    .map((row) => toDoctorDto(row, here))
    .filter(({ place }) => online || place.distanceKm === null || place.distanceKm <= radiusKm)
    .sort(
      (a, b) =>
        Number(b.place.isTakingBookings) - Number(a.place.isTakingBookings) ||
        (a.place.distanceKm ?? 0) - (b.place.distanceKm ?? 0) ||
        b.rating - a.rating
    )
}

export async function placePage(id: string) {
  const row = await db.healthPlace.findFirst({ where: { id, ...publicPlace }, include: { doctors: { where: publicDoctor, orderBy: { name: 'asc' } } } })
  if (!row) throw ApiError.notFound('Clinic')
  return { place: toPlaceDto(row), doctors: row.doctors.map((doctor) => toDoctorDto({ ...doctor, place: row })) }
}

export async function getDoctor(id: string) {
  const row = await db.healthDoctor.findFirst({ where: { id, ...publicDoctor, place: publicPlace }, include: { place: { include: withDoctors } } })
  if (!row) throw ApiError.notFound('Doctor')
  return toDoctorDto(row)
}

export const reviews = (doctorId: string) => reviewsOf({ doctorId, doctor: { ...publicDoctor, place: publicPlace } })
export async function reviewsOf(where: Prisma.HealthReviewWhereInput): Promise<ReviewDto[]> {
  const rows = await db.healthReview.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 })
  const people = await db.account.findMany({ where: { id: { in: rows.map((row) => row.customerId) } }, select: { id: true, name: true } })
  const names = new Map(people.map(({ id, name }) => [id, name]))
  return rows.map(({ id, customerId, rating, comment, createdAt }) => ({
    id, rating, comment, createdAt: createdAt.toISOString(),
    // Seeing a doctor is private: only the first letter is shown.
    customerName: names.get(customerId)?.trim() ? `${names.get(customerId)!.trim()[0]!.toUpperCase()}.` : 'Patient',
  }))
}

/* ---------- Partner ---------- */

/** The clinic, only for its owner. Someone else's is "not found". */
export async function ownPlace(ownerId: string, id: string) {
  const row = await db.healthPlace.findFirst({ where: { id, ownerId }, include: withDoctors })
  if (!row) throw ApiError.notFound('Clinic')
  return row
}
export const listOwnPlaces = async (ownerId: string) =>
  (await db.healthPlace.findMany({ where: { ownerId }, include: withDoctors, orderBy: { createdAt: 'asc' } })).map(toOwnedPlace)

const toRow = ({ location, ...input }: PlaceInput) => ({ ...input, ...location })
export const registerPlace = async (ownerId: string, input: PlaceInput) =>
  toOwnedPlace(await db.healthPlace.create({ data: { ownerId, ...toRow(input) }, include: withDoctors }))

/** Before approval the owner can correct everything and is reviewed again. */
export async function resubmitPlace(ownerId: string, id: string, input: PlaceInput) {
  const { count } = await db.healthPlace.updateMany({
    where: { id, ownerId, status: { not: 'approved' } },
    data: { ...toRow(input), status: 'pending', rejectionReason: '' },
  })
  if (!count) throw ApiError.conflict('An approved clinic changes these details through support.', 'ALREADY_APPROVED')
  return toOwnedPlace(await ownPlace(ownerId, id))
}
export const updatePlace = async (id: string, data: PlaceUpdate) =>
  toOwnedPlace(await db.healthPlace.update({ where: { id }, data, include: withDoctors }))

export const listDoctors = async (placeId: string) =>
  (await db.healthDoctor.findMany({ where: { placeId }, include: placeName, orderBy: { name: 'asc' } })).map(toOwnedDoctor)

/** A new doctor is hidden until an admin has checked the registration. Appointments already booked keep their fee and time. */
export async function saveDoctor(placeId: string, { hours, banner, ...input }: DoctorInput, id?: string) {
  const same = await db.healthDoctor.count({
    where: { placeId, council: input.council, registrationNumber: input.registrationNumber, ...(id ? { id: { not: id } } : {}) },
  })
  if (same) throw ApiError.validation({ registrationNumber: 'This doctor is already in your list.' })
  const data = { ...input, ...(banner === undefined ? {} : { banner }), hours: hours ?? Prisma.DbNull }
  if (!id) return toOwnedDoctor(await db.healthDoctor.create({ data: { placeId, ...data }, include: placeName }))
  const before = await db.healthDoctor.findFirst({ where: { id, placeId } })
  if (!before) throw ApiError.notFound('Doctor')
  const isAgain = before.status === 'rejected' || needsNewCheck(before, input)
  return toOwnedDoctor(
    await db.healthDoctor.update({ where: { id }, data: { ...data, ...(isAgain ? { status: 'pending', rejectionReason: '' } : {}) }, include: placeName })
  )
}

/* ---------- Admin ---------- */

export const listPlaces = async (status?: ApprovalStatus) =>
  (await db.healthPlace.findMany({ where: status ? { status } : {}, include: withDoctors, orderBy: { createdAt: 'desc' }, take: 500 })).map(toOwnedPlace)
export const listAllDoctors = async (status?: ApprovalStatus) =>
  (await db.healthDoctor.findMany({ where: status ? { status } : {}, include: placeName, orderBy: { createdAt: 'desc' }, take: 500 })).map(toOwnedDoctor)

export const answerOf = (answer: Decision) =>
  answer.decision === 'approve' ? { status: 'approved', rejectionReason: '' } : { status: 'rejected', rejectionReason: answer.reason }

async function changePlace(id: string, staffId: string, action: string, data: { isActive?: boolean; status?: string; rejectionReason?: string }) {
  const { count } = await db.healthPlace.updateMany({ where: { id }, data })
  if (!count) throw ApiError.notFound('Clinic')
  await recordAudit(staffId, action, 'health_place', id, data)
  return toOwnedPlace(await db.healthPlace.findUniqueOrThrow({ where: { id }, include: withDoctors }))
}
export const decidePlace = (id: string, staffId: string, answer: Decision) =>
  changePlace(id, staffId, `healthcare.place.${answer.decision}`, answerOf(answer))
export const switchPlace = (id: string, staffId: string, isActive: boolean) => changePlace(id, staffId, 'healthcare.place.update', { isActive })

export async function decideDoctor(id: string, staffId: string, answer: Decision) {
  const data = answerOf(answer)
  const row = await db.healthDoctor.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Doctor')
  const saved = await db.healthDoctor.update({ where: { id }, data, include: placeName })
  // What exactly was checked, because the doctor can change it later.
  await recordAudit(staffId, `healthcare.doctor.${answer.decision}`, 'health_doctor', id, {
    ...data, name: row.name, council: row.council, registrationNumber: row.registrationNumber, qualification: row.qualification,
  })
  return toOwnedDoctor(saved)
}

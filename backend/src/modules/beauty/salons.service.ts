import type { z } from 'zod'
import type { Decision } from '@contracts/accounts'
import type { DayExceptions, WeekHours } from '@contracts/booking'
import type {
  adminSalonUpdateSchema,
  BeautyReviewDto,
  browseSalonsSchema,
  ClinicInput,
  chairInputSchema,
  ChairDto,
  OwnedSalonDto,
  OwnedStaffDto,
  SalonDto,
  SalonInput,
  SalonPageDto,
  salonUpdateSchema,
  ServiceDto,
  ServiceInput,
  staffAvailabilitySchema,
  StaffDto,
  StaffInput,
} from '@contracts/beauty'
import { serviceCategories } from '@contracts/beauty'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { dateOf } from '@/core/booking/hours'
import { boxAround, metersBetween } from '@/core/location/geo'
import { Prisma, type BeautyChair, type BeautyPlan, type BeautySalon, type BeautyService, type BeautyStaff } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { bestOffer, canServe, fromPrice, medicalWord, withoutClinicWords } from './rules'

/* ---------- What the apps see ---------- */

export const toServiceDto = (row: BeautyService): ServiceDto => ({
  id: row.id,
  salonId: row.salonId,
  category: row.category as ServiceDto['category'],
  name: row.name,
  description: row.description,
  image: row.image,
  forWhom: row.forWhom as ServiceDto['forWhom'],
  gapMinutes: row.gapMinutes,
  finishMinutes: row.finishMinutes,
  isGapFree: row.isGapFree,
  cleanupMinutes: row.cleanupMinutes,
  needsPatchTest: row.needsPatchTest,
  safetyCheck: row.safetyCheck as ServiceDto['safetyCheck'],
  products: row.products,
  repairDays: row.repairDays,
  isAtHome: row.isAtHome,
  advanceBps: row.advanceBps,
  freeCancelDays: row.freeCancelDays,
  comboOf: row.comboOf,
  isActive: row.isActive,
  sortOrder: row.sortOrder,
  options: row.options as ServiceDto['options'],
  addons: row.addons as ServiceDto['addons'],
  levelExtraPaise: { senior: 0, expert: 0, ...(row.levelExtraPaise as object) },
})

const toStaffDto = (row: BeautyStaff): StaffDto => ({
  id: row.id,
  name: row.name,
  photo: row.photo,
  gender: row.gender as StaffDto['gender'],
  level: row.level as StaffDto['level'],
  about: row.about,
  qualification: row.qualification,
  serviceIds: row.serviceIds,
})
const toOwnedStaffDto = (row: BeautyStaff): OwnedStaffDto => ({
  ...toStaffDto(row),
  hours: row.hours as WeekHours | null,
  exceptions: row.exceptions as DayExceptions,
  isActive: row.isActive,
})
const toChairDto = ({ id, name, kind, isActive }: BeautyChair): ChairDto => ({ id, name, kind: kind as ChairDto['kind'], isActive })

type SalonRow = BeautySalon & {
  services: Pick<BeautyService, 'id' | 'category' | 'options'>[]
  plans: Pick<BeautyPlan, 'pricePaise' | 'discountBps' | 'sessions'>[]
}
const activePlans = { where: { isActive: true }, select: { pricePaise: true, discountBps: true, sessions: true } } as const
const withPrices = { services: { where: { isActive: true }, select: { id: true, category: true, options: true } }, plans: activePlans } as const

/** The licence for laser is checked and still valid. */
const isClinic = (row: BeautySalon) =>
  row.clinicStatus === 'approved' && row.clinicUntil !== null && row.clinicUntil.toISOString().slice(0, 10) >= dateOf(new Date())

function toSalonDto(row: SalonRow, distanceKm: number | null = null): SalonDto {
  const services = row.services.map(({ id, category, options }) => ({ id, category, options: options as ServiceDto['options'] }))
  const prices = services.map(({ options }) => fromPrice(options))
  const clinic = isClinic(row)
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    addressLine: row.addressLine,
    area: row.area,
    city: row.city,
    state: row.state,
    pincode: row.pincode,
    location: { latitude: row.latitude, longitude: row.longitude },
    serves: row.serves as SalonDto['serves'],
    photos: row.photos,
    hours: row.hours as WeekHours,
    rating: row.ratingCount ? Math.round((row.ratingSum / row.ratingCount) * 10) / 10 : 0,
    ratingCount: row.ratingCount,
    isAcceptingBookings: row.isAcceptingBookings,
    fromPaise: prices.length ? Math.min(...prices) : null,
    offersHome: row.offersHome,
    travelPaise: row.travelPaise,
    homeRadiusKm: row.homeRadiusKm,
    isClinic: clinic,
    distanceKm,
    // Laser cannot be booked without a valid licence.
    categories: serviceCategories.filter((one) => (one !== 'laser' || clinic) && services.some(({ category }) => category === one)),
    offerBps: bestOffer(row.plans as unknown as Parameters<typeof bestOffer>[0], services),
  }
}
const toOwnedDto = (row: SalonRow): OwnedSalonDto => ({
  ...toSalonDto(row),
  ownerName: row.ownerName,
  phone: row.phone,
  gstNumber: row.gstNumber,
  exceptions: row.exceptions as DayExceptions,
  autoConfirm: row.autoConfirm,
  isActive: row.isActive,
  status: row.status as OwnedSalonDto['status'],
  rejectionReason: row.rejectionReason,
  commissionBps: row.commissionBps,
  travelMinutes: row.travelMinutes,
  clinic: row.clinic as OwnedSalonDto['clinic'],
  clinicStatus: row.clinicStatus as OwnedSalonDto['clinicStatus'],
  clinicReason: row.clinicReason,
  createdAt: row.createdAt.toISOString(),
})

/* ---------- Customer ---------- */

const isPublic = { status: 'approved', isActive: true } as const

export async function browse(query: z.infer<typeof browseSalonsSchema>): Promise<SalonDto[]> {
  const { latitude, longitude, radiusKm, search, category, serves, minRating, atHome } = query
  const here = latitude !== undefined && longitude !== undefined ? { latitude, longitude } : null
  const contains = { contains: search, mode: 'insensitive' } as const
  const isFor = serves && serves !== 'all' ? { in: [serves, 'all'] } : undefined
  const rows = await db.beautySalon.findMany({
    where: {
      ...isPublic,
      ...(here ? boxAround(here, radiusKm) : {}),
      // A unisex salon serves everybody.
      ...(isFor ? { serves: isFor } : {}),
      ...(atHome === 'true' ? { offersHome: true } : {}),
      ...(category === 'laser' ? { clinicStatus: 'approved', clinicUntil: { gte: new Date(dateOf(new Date())) } } : {}),
      // It must also have such a service for them, not only for others.
      services: { some: { isActive: true, ...(category ? { category } : {}), ...(isFor ? { forWhom: isFor } : {}), ...(atHome === 'true' ? { isAtHome: true } : {}) } },
      ...(search
        ? { OR: [{ name: contains }, { area: contains }, { services: { some: { isActive: true, name: contains } } }] }
        : {}),
    },
    include: withPrices,
    orderBy: { name: 'asc' },
    take: 300,
  })
  return rows
    .map((row) => toSalonDto(row, here ? Math.round(metersBetween(here, row) / 100) / 10 : null))
    .filter((salon) => salon.distanceKm === null || salon.distanceKm <= radiusKm)
    .filter((salon) => !minRating || salon.rating >= minRating)
    .sort(
      (a, b) =>
        Number(b.isAcceptingBookings) - Number(a.isAcceptingBookings) ||
        (a.distanceKm ?? 0) - (b.distanceKm ?? 0) ||
        b.rating - a.rating
    )
}

export async function page(id: string): Promise<SalonPageDto> {
  const row = await db.beautySalon.findFirst({
    where: { id, ...isPublic },
    include: {
      services: { where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] },
      staff: { where: { isActive: true }, orderBy: { name: 'asc' } },
      plans: activePlans,
    },
  })
  if (!row) throw ApiError.notFound('Salon')
  return { salon: toSalonDto(row), services: row.services.filter(({ category }) => category !== 'laser' || isClinic(row)).map(toServiceDto), staff: row.staff.map(toStaffDto) }
}

export async function reviews(salonId: string): Promise<BeautyReviewDto[]> {
  const rows = await db.beautyReview.findMany({ where: { salonId }, orderBy: { createdAt: 'desc' }, take: 100 })
  const people = await db.account.findMany({ where: { id: { in: rows.map((row) => row.customerId) } } })
  const names = new Map(people.map(({ id, name }) => [id, name]))
  return rows.map(({ id, customerId, rating, comment, createdAt }) => ({
    id, rating, comment, createdAt: createdAt.toISOString(),
    // The first name is enough for a public page.
    customerName: names.get(customerId)?.split(' ')[0] || 'Customer',
  }))
}

export async function addReview(customerId: string, orderId: string, input: { rating: number; comment: string }) {
  const visit = await db.beautyAppointment.findFirst({
    where: { orderId, isWalkIn: false, order: { customerId } },
    include: { order: true },
  })
  if (!visit) throw ApiError.notFound('Visit')
  if (visit.order.status !== 'completed') throw ApiError.conflict('You can rate a visit after it is finished.', 'NOT_COMPLETED')
  await db.$transaction(async (tx) => {
    const { count } = await tx.beautyReview.createMany({
      data: [{ appointmentId: orderId, salonId: visit.salonId, customerId, ...input }],
      skipDuplicates: true,
    })
    if (!count) throw ApiError.conflict('You have already rated this visit.', 'ALREADY_REVIEWED')
    await tx.beautySalon.update({
      where: { id: visit.salonId },
      data: { ratingSum: { increment: input.rating }, ratingCount: { increment: 1 } },
    })
  })
}

export async function favorites(customerId: string) {
  const rows = await db.beautyFavorite.findMany({
    where: { customerId, salon: isPublic },
    include: { salon: { include: withPrices } },
    orderBy: { createdAt: 'desc' },
  })
  return rows.map((row) => toSalonDto(row.salon))
}
export async function saveFavorite(customerId: string, salonId: string) {
  if (!(await db.beautySalon.count({ where: { id: salonId, ...isPublic } }))) throw ApiError.notFound('Salon')
  await db.beautyFavorite.createMany({ data: [{ customerId, salonId }], skipDuplicates: true })
}
export const removeFavorite = async (customerId: string, salonId: string) =>
  void (await db.beautyFavorite.deleteMany({ where: { customerId, salonId } }))

/* ---------- Owner: the salon ---------- */

/** The salon, only for its owner. Someone else's is "not found". */
export async function ownSalon(ownerId: string, id: string) {
  const row = await db.beautySalon.findFirst({ where: { id, ownerId }, include: withPrices })
  if (!row) throw ApiError.notFound('Salon')
  return row
}
export const listOwn = async (ownerId: string) =>
  (await db.beautySalon.findMany({ where: { ownerId }, include: withPrices, orderBy: { createdAt: 'asc' } })).map(toOwnedDto)

const toRow = ({ location, ...input }: SalonInput) => ({ ...input, ...location })

export const register = async (ownerId: string, input: SalonInput) =>
  toOwnedDto(await db.beautySalon.create({ data: { ownerId, ...toRow(input) }, include: withPrices }))

/** Before approval the owner can correct everything and is reviewed again. */
export async function resubmit(ownerId: string, id: string, input: SalonInput) {
  await ownSalon(ownerId, id)
  const { count } = await db.beautySalon.updateMany({
    where: { id, ownerId, status: { not: 'approved' } },
    data: { ...toRow(input), status: 'pending', rejectionReason: '' },
  })
  if (!count) throw ApiError.conflict('An approved salon changes these details through support.', 'ALREADY_APPROVED')
  return toOwnedDto(await ownSalon(ownerId, id))
}

export const updateOwn = async (id: string, data: z.infer<typeof salonUpdateSchema>) =>
  toOwnedDto(await db.beautySalon.update({ where: { id }, data, include: withPrices }))

/** A new licence is checked again. Until then nobody can book laser. */
export async function saveClinic(ownerId: string, id: string, clinic: ClinicInput) {
  if (clinic.licenceUntil < dateOf(new Date())) throw ApiError.validation({ licenceUntil: 'This licence is over.' })
  const row = await db.beautySalon.update({
    where: { id },
    data: { clinic, clinicUntil: new Date(clinic.licenceUntil), clinicStatus: 'pending', clinicReason: '' },
    include: withPrices,
  })
  await recordAudit(ownerId, 'beauty.clinic.send', 'beauty_salon', id)
  return toOwnedDto(row)
}

/* ---------- Owner: services, chairs and staff ---------- */

export const listServices = async (salonId: string) =>
  (await db.beautyService.findMany({ where: { salonId }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] })).map(toServiceDto)

async function checkService(salonId: string, input: ServiceInput, id?: string) {
  const texts = [input.name, input.description, ...input.options.map((option) => option.label)]
  const word = medicalWord(...(input.category === 'laser' ? texts.map(withoutClinicWords) : texts))
  if (word) {
    throw ApiError.validation({ name: `"${word}" is a medical word. A salon service must not promise to treat or heal.` })
  }
  const salon = await db.beautySalon.findUniqueOrThrow({ where: { id: salonId }, select: { serves: true, clinicStatus: true } })
  if (!canServe(salon.serves, input.forWhom)) {
    throw ApiError.validation({ forWhom: `Your salon serves ${salon.serves} only.` })
  }
  if (input.category === 'laser' && salon.clinicStatus !== 'approved') {
    throw ApiError.validation({ category: 'First send your clinic licence, under More. An admin checks it.' })
  }
  // Nail tools touch many people, so this check cannot be left out.
  if (input.category === 'nails') input.safetyCheck = 'tools'
  // A small spot is always tried before laser.
  if (input.category === 'laser') input.needsPatchTest = true

  const all = await db.beautyService.findMany({ where: { salonId } })
  const priceById = new Map(all.map((row) => [row.id, fromPrice(row.options as ServiceDto['options'])]))
  if (id) priceById.set(id, fromPrice(input.options))
  if (input.comboOf.length) {
    if (input.comboOf.some((part) => part === id || !priceById.has(part))) {
      throw ApiError.validation({ comboOf: 'Choose other services of this salon.' })
    }
    const sum = input.comboOf.reduce((total, part) => total + priceById.get(part)!, 0)
    if (fromPrice(input.options) > sum) throw ApiError.validation({ options: 'A combo cannot cost more than its services.' })
  }
  // A lower price of one service must not make a combo with it more expensive than its parts.
  const broken = all.find(
    (row) =>
      id && row.id !== id && row.isActive && row.comboOf.includes(id) &&
      priceById.get(row.id)! > row.comboOf.reduce((total, part) => total + (priceById.get(part) ?? 0), 0)
  )
  if (broken) throw ApiError.validation({ options: `First lower the price of the combo "${broken.name}".` })
}

export async function createService(salonId: string, input: ServiceInput) {
  await checkService(salonId, input)
  return toServiceDto(await db.beautyService.create({ data: { salonId, ...input } }))
}
/** Visits already booked keep their name, price and time. */
export async function updateService(salonId: string, id: string, input: ServiceInput) {
  await checkService(salonId, input, id)
  const { count } = await db.beautyService.updateMany({ where: { id, salonId }, data: input })
  if (!count) throw ApiError.notFound('Service')
  return toServiceDto(await db.beautyService.findUniqueOrThrow({ where: { id } }))
}

export const listChairs = async (salonId: string) =>
  (await db.beautyChair.findMany({ where: { salonId }, orderBy: { name: 'asc' } })).map(toChairDto)

type ChairInput = z.infer<typeof chairInputSchema>
export async function saveChair(salonId: string, input: ChairInput, id?: string) {
  const taken = await db.beautyChair.findFirst({ where: { salonId, name: input.name, ...(id ? { id: { not: id } } : {}) } })
  if (taken) throw ApiError.validation({ name: 'There is already a chair with this name.' })
  if (!id) return toChairDto(await db.beautyChair.create({ data: { salonId, ...input } }))
  const { count } = await db.beautyChair.updateMany({ where: { id, salonId }, data: input })
  if (!count) throw ApiError.notFound('Chair')
  return toChairDto(await db.beautyChair.findUniqueOrThrow({ where: { id } }))
}

export const listStaff = async (salonId: string) =>
  (await db.beautyStaff.findMany({ where: { salonId }, orderBy: { name: 'asc' } })).map(toOwnedStaffDto)

export async function saveStaff(salonId: string, { hours, ...input }: StaffInput, id?: string) {
  const known = await db.beautyService.count({ where: { salonId, id: { in: input.serviceIds } } })
  if (known !== input.serviceIds.length) throw ApiError.validation({ serviceIds: 'Choose services of this salon.' })
  const data = { ...input, hours: hours ?? Prisma.DbNull }
  if (!id) return toOwnedStaffDto(await db.beautyStaff.create({ data: { salonId, ...data } }))
  const { count } = await db.beautyStaff.updateMany({ where: { id, salonId }, data })
  if (!count) throw ApiError.notFound('Staff member')
  return toOwnedStaffDto(await db.beautyStaff.findUniqueOrThrow({ where: { id } }))
}

export async function setAvailability(salonId: string, id: string, input: z.infer<typeof staffAvailabilitySchema>) {
  const { count } = await db.beautyStaff.updateMany({
    where: { id, salonId },
    data: { hours: input.hours ?? Prisma.DbNull, exceptions: input.exceptions },
  })
  if (!count) throw ApiError.notFound('Staff member')
  return toOwnedStaffDto(await db.beautyStaff.findUniqueOrThrow({ where: { id } }))
}

/* ---------- Admin ---------- */

export const listAll = async (status?: string) =>
  (await db.beautySalon.findMany({ where: { status }, include: withPrices, orderBy: { createdAt: 'desc' }, take: 500 })).map(toOwnedDto)

type AdminChange = z.infer<typeof adminSalonUpdateSchema> & { status?: string; rejectionReason?: string; clinicStatus?: string; clinicReason?: string }
async function changeAsAdmin(id: string, staffId: string, action: string, data: AdminChange) {
  const { count } = await db.beautySalon.updateMany({ where: { id }, data })
  if (!count) throw ApiError.notFound('Salon')
  await recordAudit(staffId, action, 'beauty_salon', id, data)
  return toOwnedDto(await db.beautySalon.findUniqueOrThrow({ where: { id }, include: withPrices }))
}
export const updateAsAdmin = (id: string, staffId: string, data: z.infer<typeof adminSalonUpdateSchema>) =>
  changeAsAdmin(id, staffId, 'beauty.salon.update', data)
export const decide = (id: string, staffId: string, answer: Decision) =>
  changeAsAdmin(id, staffId, `beauty.salon.${answer.decision}`, {
    status: answer.decision === 'approve' ? 'approved' : 'rejected',
    rejectionReason: answer.decision === 'approve' ? '' : answer.reason,
  })
export async function decideClinic(id: string, staffId: string, answer: Decision) {
  if (!(await db.beautySalon.count({ where: { id, clinicStatus: { not: '' } } }))) throw ApiError.notFound('Licence')
  return changeAsAdmin(id, staffId, `beauty.clinic.${answer.decision}`, {
    clinicStatus: answer.decision === 'approve' ? 'approved' : 'rejected',
    clinicReason: answer.decision === 'approve' ? '' : answer.reason,
  })
}

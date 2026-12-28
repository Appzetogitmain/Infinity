import type { AdminVehicleDto, DecideVehicle, VehicleDto, VehicleInput, VehicleStatus } from '@contracts/pet-care/transport'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { PetVehicle, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { visible } from './providers.service'
import { cratesOf } from './transport.rules'

/** The vehicles of a partner. An approved one is the "pet tag": without it there are no offers. */

const MAX_VEHICLES = 20

const vehicleDto = (row: PetVehicle): VehicleDto => ({
  id: row.id, name: row.name, plate: row.plate, isClosedCabin: row.isClosedCabin, hasAc: row.hasAc, hasAirFlow: row.hasAirFlow, crates: cratesOf(row), photo: row.photo,
  approvalStatus: row.approvalStatus as VehicleStatus, refusalReason: row.refusalReason, isActive: row.isActive,
  requestedAt: row.requestedAt.toISOString(), createdAt: row.createdAt.toISOString(),
})

export const listVehicles = async (providerId: string) =>
  (await db.petVehicle.findMany({ where: { providerId }, orderBy: { createdAt: 'asc' } })).map(vehicleDto)

async function ownVehicle(providerId: string, id: string) {
  const row = await db.petVehicle.findFirst({ where: { id, providerId } })
  if (!row) throw ApiError.notFound('Vehicle')
  return row
}

const samePlate = () => ApiError.validation({ plate: 'You have a vehicle with this number plate already.' })
/** Saved twice at the same moment: the database lets only one through. */
const plateTaken = (error: unknown): never => {
  throw (error as { code?: string }).code === 'P2002' ? samePlate() : error
}
/** Every change of what our team looked at has to be looked at again. */
export async function saveVehicle(providerId: string, id: string | null, { crates, ...input }: VehicleInput) {
  const before = id ? await ownVehicle(providerId, id) : null
  if (!(await db.petProvider.count({ where: { id: providerId, works: { has: 'transport' } } }))) {
    throw ApiError.conflict('Add pet transport to your work first.', 'NOT_TRANSPORT')
  }
  const own = await db.petVehicle.findMany({ where: { providerId } })
  if (!before && own.length >= MAX_VEHICLES) throw ApiError.conflict(`You can have at most ${MAX_VEHICLES} vehicles.`, 'TOO_MANY_VEHICLES')
  if (own.some((one) => one.plate === input.plate && one.id !== id)) throw samePlate()
  const data = { ...input, cratesSmall: crates.small, cratesMedium: crates.medium, cratesLarge: crates.large, cratesGiant: crates.giant }
  if (!before) return vehicleDto(await db.petVehicle.create({ data: { ...data, providerId } }).catch(plateTaken))
  const isSame = Object.entries(data).every(([name, value]) => before[name as keyof PetVehicle] === value)
  if (isSame) return vehicleDto(before)
  return vehicleDto(await db.petVehicle.update({ where: { id: before.id }, data: { ...data, approvalStatus: 'pending', refusalReason: '', requestedAt: new Date() } }).catch(plateTaken))
}

export async function setVehicleActive(providerId: string, id: string, isActive: boolean) {
  await ownVehicle(providerId, id)
  return vehicleDto(await db.petVehicle.update({ where: { id }, data: { isActive } }))
}

/** Approved, switched on, and of an approved partner who drives and is shown. Also the vehicle of someone who takes no new requests now. */
export const tagged = (): Prisma.PetVehicleWhereInput => ({ approvalStatus: 'approved', isActive: true, provider: { AND: [visible(), { works: { has: 'transport' } }] } })

/* ---------- Admin ---------- */

const withOwner = { provider: true } as const
const adminDto = ({ provider, ...row }: Prisma.PetVehicleGetPayload<{ include: typeof withOwner }>): AdminVehicleDto =>
  ({ ...vehicleDto(row), provider: { id: provider.id, name: provider.name, phone: provider.phone, city: provider.city } })

export const listForAdmin = async (approvalStatus?: VehicleStatus) =>
  (await db.petVehicle.findMany({ where: approvalStatus ? { approvalStatus } : {}, include: withOwner, orderBy: { requestedAt: 'desc' }, take: 500 })).map(adminDto)

/** Approves a vehicle, or refuses one with a reason. An approved one can be refused later too, such as after a complaint. */
export async function decide(staffId: string, id: string, { isApproved, reason, requestedAt }: DecideVehicle) {
  const row = await db.petVehicle.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Vehicle')
  if (isApproved && !row.hasAirFlow) throw ApiError.conflict('No fresh air reaches the back of this vehicle, so it cannot carry pets.', 'NOT_FIT')
  const { count } = await db.petVehicle.updateMany({
    where: { id, requestedAt: new Date(requestedAt), approvalStatus: { in: isApproved ? ['pending', 'refused'] : ['pending', 'approved'] } },
    data: { approvalStatus: isApproved ? 'approved' : 'refused', refusalReason: isApproved ? '' : reason },
  })
  if (!count) throw ApiError.conflict('This vehicle was changed or answered since you opened it. Look at it again.', 'CHANGED')
  await recordAudit(staffId, `pet-care.vehicle.${isApproved ? 'approve' : 'refuse'}`, 'pet_vehicle', id, { reason })
  return adminDto(await db.petVehicle.findUniqueOrThrow({ where: { id }, include: withOwner }))
}

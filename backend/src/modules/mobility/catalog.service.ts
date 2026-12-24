import {
  fareRuleSchema,
  type CityInput,
  type FareDto,
  type FareInput,
  type GoodsTypeDto,
  type GoodsTypeInput,
  type InsurancePlanInput,
  type PromoInput,
  type RentalStoreInput,
  type RentalVehicleInput,
  type SurgeSlotInput,
  type VehicleTypeDto,
  type VehicleTypeInput,
  type ZoneDto,
  type ZoneInput,
} from '@contracts/mobility'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma, type TaxiFare, type TaxiGoodsType, type TaxiVehicleType, type TaxiZone } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { savePromo as writePromo } from './promos.service'

/** What the admin sets up. Nothing is deleted, because old rides point to it: it is switched off instead. */
const zoneDto = ({ id, cityId, name, polygon, isSurgeOn, maxOutstationKm, isAirport, airportFeePaise, isActive }: TaxiZone): ZoneDto => ({
  id, cityId, name, polygon: polygon as ZoneDto['polygon'], isSurgeOn, maxOutstationKm,
  isAirport, airportFeePaise, isActive,
})
export const vehicleTypeDto = (row: TaxiVehicleType): VehicleTypeDto => ({
  id: row.id,
  name: row.name,
  services: row.services as VehicleTypeDto['services'],
  driverVehicles: row.driverVehicles as VehicleTypeDto['driverVehicles'],
  seats: row.seats,
  imageUrl: row.imageUrl,
  sortOrder: row.sortOrder,
  bidStepPaise: row.bidStepPaise,
  bidMaxPaise: row.bidMaxPaise,
  isActive: row.isActive,
})
const fareDto = ({ id, vehicleTypeId, cityId, zoneId, service, rule, isActive }: TaxiFare): FareDto => ({
  id, vehicleTypeId, cityId, zoneId, service: service as FareDto['service'], rule: fareRuleSchema.parse(rule), isActive,
})
const goodsDto = ({ id, name, weightSlots, isActive }: TaxiGoodsType): GoodsTypeDto => ({
  id, name, weightSlots: weightSlots as GoodsTypeDto['weightSlots'], isActive,
})

/** Turns database errors into messages, and records who changed what. */
async function saved<T extends { id: string }>(what: string, staffId: string, input: object, save: Promise<T>) {
  try {
    const row = await save
    await recordAudit(staffId, `mobility.${what}.save`, what, row.id, input as Prisma.InputJsonValue)
    return row
  } catch (error) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : ''
    if (code === 'P2002') throw ApiError.validation({ name: 'This name is already used.' })
    if (code === 'P2025') throw ApiError.notFound('Entry')
    if (code === 'P2003') throw ApiError.conflict('Something this entry points to does not exist.', 'UNKNOWN_REFERENCE')
    throw error
  }
}

export const listCities = () => db.taxiCity.findMany({ orderBy: { name: 'asc' } })
export const saveCity = (id: string | null, staffId: string, data: CityInput) =>
  saved('city', staffId, data, id ? db.taxiCity.update({ where: { id }, data }) : db.taxiCity.create({ data }))

export const listZones = async () => (await db.taxiZone.findMany({ orderBy: { name: 'asc' } })).map(zoneDto)
export const saveZone = async (id: string | null, staffId: string, data: ZoneInput) =>
  zoneDto(await saved('zone', staffId, data, id ? db.taxiZone.update({ where: { id }, data }) : db.taxiZone.create({ data })))

const vehicleOrder = [{ sortOrder: 'asc' as const }, { name: 'asc' as const }]
export const listVehicleTypes = async () =>
  (await db.taxiVehicleType.findMany({ orderBy: vehicleOrder })).map(vehicleTypeDto)
export const saveVehicleType = async (id: string | null, staffId: string, data: VehicleTypeInput) =>
  vehicleTypeDto(
    await saved(
      'vehicle_type',
      staffId,
      data,
      id ? db.taxiVehicleType.update({ where: { id }, data }) : db.taxiVehicleType.create({ data })
    )
  )

export const listFares = async () => (await db.taxiFare.findMany({ orderBy: { createdAt: 'desc' } })).map(fareDto)
export async function saveFare(id: string | null, staffId: string, input: FareInput) {
  if (input.zoneId) {
    const zone = await db.taxiZone.findUnique({ where: { id: input.zoneId } })
    if (zone?.cityId !== input.cityId) throw ApiError.validation({ zoneId: 'This zone is not in the city.' })
  }
  const { vehicleTypeId, cityId, zoneId, service } = input
  const same = await db.taxiFare.findFirst({
    where: { vehicleTypeId, cityId, zoneId, service, isActive: true, ...(id ? { id: { not: id } } : {}) },
  })
  if (same && input.isActive) throw ApiError.conflict('This vehicle already has a fare here. Edit that one.', 'FARE_EXISTS')
  const data = { ...input, updatedBy: staffId }
  return fareDto(
    await saved('fare', staffId, input, id ? db.taxiFare.update({ where: { id }, data }) : db.taxiFare.create({ data }))
  )
}

export const listSurgeSlots = () => db.taxiSurgeSlot.findMany({ orderBy: { createdAt: 'desc' } })
export const saveSurgeSlot = (id: string | null, staffId: string, data: SurgeSlotInput) =>
  saved('surge_slot', staffId, data, id ? db.taxiSurgeSlot.update({ where: { id }, data }) : db.taxiSurgeSlot.create({ data }))

export const listGoodsTypes = async (onlyActive = false) =>
  (await db.taxiGoodsType.findMany({ where: onlyActive ? { isActive: true } : {}, orderBy: { name: 'asc' } })).map(goodsDto)
export const saveGoodsType = async (id: string | null, staffId: string, data: GoodsTypeInput) =>
  goodsDto(
    await saved('goods_type', staffId, data, id ? db.taxiGoodsType.update({ where: { id }, data }) : db.taxiGoodsType.create({ data }))
  )

export const savePromo = (id: string | null, staffId: string, data: PromoInput) =>
  saved('promo', staffId, data, writePromo(id, data))

export const listInsurancePlans = (onlyActive = false) =>
  db.taxiInsurancePlan.findMany({ where: onlyActive ? { isActive: true } : {}, orderBy: { pricePaise: 'asc' } })
export const saveInsurancePlan = (id: string | null, staffId: string, data: InsurancePlanInput) =>
  saved(
    'insurance_plan',
    staffId,
    data,
    id ? db.taxiInsurancePlan.update({ where: { id }, data }) : db.taxiInsurancePlan.create({ data })
  )

export const listRentalStores = () => db.taxiRentalStore.findMany({ orderBy: { name: 'asc' } })
export const saveRentalStore = (id: string | null, staffId: string, data: RentalStoreInput) =>
  saved('rental_store', staffId, data, id ? db.taxiRentalStore.update({ where: { id }, data }) : db.taxiRentalStore.create({ data }))

export const listRentalVehicles = () => db.taxiRentalVehicle.findMany({ orderBy: { name: 'asc' } })
export async function saveRentalVehicle(id: string | null, staffId: string, data: RentalVehicleInput) {
  const stores = await db.taxiRentalStore.count({ where: { id: { in: data.storeIds } } })
  if (stores !== new Set(data.storeIds).size) throw ApiError.validation({ storeIds: 'Choose a store from the list.' })
  return saved(
    'rental_vehicle',
    staffId,
    data,
    id ? db.taxiRentalVehicle.update({ where: { id }, data }) : db.taxiRentalVehicle.create({ data })
  )
}

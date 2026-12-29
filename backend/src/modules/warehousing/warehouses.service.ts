import type {
  AdminWarehouseDto, BinDto, BinsInput, GoodsType, MeDto, OwnWarehouseInput, Role, SellerDto, SellerInput, SpaceDto, WarehouseDto, WarehouseInput, ZoneDto, ZoneInput, ZoneKind,
} from '@contracts/warehousing'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Warehouse, WarehouseSeller, WarehouseZone } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dayOf, today, type Tx } from './common'
import { unitsTaken, type Reserved } from './rules'
import { invites } from './staff.service'

/** Sellers, buildings, their zones and bins, and what an admin decides about them. */

const MAX_WAREHOUSES = 20
const MAX_ZONES = 100
const MAX_BINS = 10_000

const isOther = (error: unknown) => (error as { code?: string }).code === 'P2002'
const taken = (field: string, message: string) => (error: unknown): never => {
  throw isOther(error) ? ApiError.validation({ [field]: message }) : error
}

const base = ({ id, ownerId, name, contactName, phone, about, addressLine, city, state, pincode, approvalStatus, rejectionReason, isActive, createdAt }: Warehouse) => ({
  id, isOurs: ownerId === null, name, contactName, phone, about, addressLine, city, state, pincode, approvalStatus: approvalStatus as WarehouseDto['approvalStatus'], rejectionReason, isActive, createdAt: createdAt.toISOString(),
})
const sellerDto = ({ id, businessName, contactName, phone, email, gstin, addressLine, city, state, pincode }: WarehouseSeller): SellerDto => ({
  id, businessName, contactName, phone, email, gstin, addressLine, city, state, pincode,
})

export async function me({ id, phone }: { id: string; phone: string }): Promise<MeDto> {
  const [seller, own, works, asked] = await Promise.all([
    db.warehouseSeller.findUnique({ where: { accountId: id } }),
    db.warehouse.findMany({ where: { ownerId: id }, orderBy: { createdAt: 'asc' } }),
    db.warehouseStaff.findMany({ where: { phone, status: 'active' }, include: { warehouse: true } }),
    invites(phone),
  ])
  return {
    seller: seller && sellerDto(seller), invites: asked,
    warehouses: [...own.map((row) => ({ ...base(row), role: 'owner' as Role })), ...works.filter(({ warehouse }) => warehouse.ownerId !== id).map(({ warehouse, role }) => ({ ...base(warehouse), role: role as Role }))],
  }
}

export const saveSeller = async (accountId: string, input: SellerInput) => sellerDto(await db.warehouseSeller.upsert({ where: { accountId }, create: { ...input, accountId }, update: input }))
export async function sellerOf(accountId: string) {
  const seller = await db.warehouseSeller.findUnique({ where: { accountId } })
  if (!seller) throw ApiError.conflict('Fill in your business first.', 'NO_SELLER')
  return seller
}

/* ---------- The warehouse ---------- */

/** Hidden from sellers until an admin approves it. */
export async function register(ownerId: string, input: WarehouseInput): Promise<WarehouseDto> {
  if ((await db.warehouse.count({ where: { ownerId } })) >= MAX_WAREHOUSES) throw ApiError.conflict(`One login can have at most ${MAX_WAREHOUSES} warehouses.`, 'TOO_MANY')
  return { ...base(await db.warehouse.create({ data: { ...input, ownerId } })), role: 'owner' }
}
/** One that was refused goes back to the admin with what was changed. */
export async function update(id: string, role: Role, input: WarehouseInput): Promise<WarehouseDto> {
  const { approvalStatus } = await db.warehouse.findUniqueOrThrow({ where: { id } })
  const again = approvalStatus === 'rejected' ? { approvalStatus: 'pending', rejectionReason: '' } : {}
  return { ...base(await db.warehouse.update({ where: { id }, data: { ...input, ...again } })), role }
}

/* ---------- Space ---------- */

/** Contracts that keep space, with the days they keep it. After its last day a contract still does, until the goods are gone. */
export async function reservedIn(client: Tx, zoneIds: readonly string[], except?: string) {
  const rows = await client.warehouseContract.findMany({
    where: { zoneId: { in: [...zoneIds] }, order: { status: { in: ['quoted', 'active', 'suspended', 'notice_given'] } } }, include: { order: true },
  })
  const now = new Date()
  return rows
    .filter(({ orderId, order, quoteUntil, paidPaise }) => orderId !== except && (order.status !== 'quoted' || paidPaise > 0 || (quoteUntil && quoteUntil > now)))
    .map(({ zoneId, units, startDay, endDay, noticeEndsOn }): Reserved & { zoneId: string } => {
      const last = noticeEndsOn ?? endDay
      return { zoneId, units, from: dayOf(startDay), to: last && dayOf(last) >= today(now) ? dayOf(last) : null }
    })
}
export const lockZone = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM warehouse_zones WHERE id = ${id}::uuid FOR UPDATE`

type Place = Pick<WarehouseZone, 'kind' | 'minTenths' | 'maxTenths' | 'areaSqft' | 'heightFt' | 'docks' | 'photos' | 'rules' | 'accessHours'>
/** What a seller reads about the place itself. */
const placeOf = ({ kind, minTenths, maxTenths, areaSqft, heightFt, docks, photos, rules, accessHours }: Place) => ({ kind: kind as ZoneKind, minTenths, maxTenths, areaSqft, heightFt, docks, photos, rules, accessHours })

export async function zones(warehouseId: string): Promise<ZoneDto[]> {
  const rows = await db.warehouseZone.findMany({ where: { warehouseId }, include: { bins: true }, orderBy: { createdAt: 'asc' } })
  const reserved = await reservedIn(db, rows.map(({ id }) => id))
  return rows.map(({ id, code, name, units, goods, ratePaise, isActive, bins, sensorKeyHash, ...row }) => ({
    id, code, name, units, goods: goods as ZoneDto['goods'], ratePaise, isActive, ...placeOf(row), hasSensor: sensorKeyHash !== null, bins: bins.length, unitsFree: units - unitsTaken(reserved.filter(({ zoneId }) => zoneId === id), today(), null),
  }))
}

export async function saveZone(warehouseId: string, id: string | null, input: ZoneInput) {
  const problem = taken('code', 'This code is already used here.')
  if (!id) {
    if ((await db.warehouseZone.count({ where: { warehouseId } })) >= MAX_ZONES) throw ApiError.conflict(`At most ${MAX_ZONES} zones.`, 'TOO_MANY')
    await db.warehouseZone.create({ data: { ...input, warehouseId } }).catch(problem)
  } else {
    await db.$transaction(async (tx) => {
      await lockZone(tx, id)
      const before = await tx.warehouseZone.findFirst({ where: { id, warehouseId } })
      if (!before) throw ApiError.notFound('Zone')
      if (before.kind !== input.kind && (await reservedIn(tx, [id])).length) throw ApiError.validation({ kind: 'This cannot change while a contract uses the zone.' })
      const used = unitsTaken(await reservedIn(tx, [id]), today(), null)
      if (input.units < used) throw ApiError.validation({ units: `${used} places are already promised to sellers.` })
      await tx.warehouseZone.update({ where: { id }, data: input })
    }).catch(problem)
  }
  return zones(warehouseId)
}

export async function bins(warehouseId: string): Promise<BinDto[]> {
  const [rows, stock] = await Promise.all([
    db.warehouseBin.findMany({ where: { warehouseId }, include: { zone: true } }), db.warehouseStock.findMany({ where: { warehouseId, quantity: { gt: 0 } }, include: { product: true } }),
  ])
  const inside = new Map<string, { items: number; grams: number }>()
  for (const { binId, quantity, product } of stock) {
    const { items, grams } = inside.get(binId) ?? { items: 0, grams: 0 }
    inside.set(binId, { items: items + quantity, grams: grams + quantity * product.unitGrams })
  }
  return rows
    .map(({ id, code, zoneId, zone, maxGrams, isActive }) => ({ id, code, zoneId, zoneCode: zone.code, maxGrams, isActive, ...(inside.get(id) ?? { items: 0, grams: 0 }) }))
    .sort((a, b) => a.code.localeCompare(b.code))
}

/** Codes such as "A-01-3": rack, level and place. Those that are there already stay as they are. */
export async function addBins(warehouseId: string, { zoneId, rack, levels, places, maxGrams }: BinsInput) {
  if (!(await db.warehouseZone.findFirst({ where: { id: zoneId, warehouseId } }))) throw ApiError.validation({ zoneId: 'Choose a zone of this warehouse.' })
  if ((await db.warehouseBin.count({ where: { warehouseId } })) + levels * places > MAX_BINS) throw ApiError.conflict(`At most ${MAX_BINS} bins.`, 'TOO_MANY')
  const codes = Array.from({ length: levels }, (_, level) => Array.from({ length: places }, (_, place) => `${rack}-${String(level + 1).padStart(2, '0')}-${place + 1}`)).flat()
  await db.warehouseBin.createMany({ data: codes.map((code) => ({ warehouseId, zoneId, code, maxGrams })), skipDuplicates: true })
  return bins(warehouseId)
}
/** A closed bin takes nothing in and gives nothing out for new orders. */
export async function setBin(warehouseId: string, id: string, isActive: boolean) {
  const { count } = await db.warehouseBin.updateMany({ where: { id, warehouseId }, data: { isActive } })
  if (!count) throw ApiError.notFound('Bin')
  return bins(warehouseId)
}

/** Where a seller can store goods, or rent space. A rented place is not listed as long as it is taken. */
export async function spaces(): Promise<SpaceDto[]> {
  const rows = await db.warehouse.findMany({ where: { approvalStatus: 'approved', isActive: true }, include: { zones: { where: { isActive: true } } }, orderBy: { createdAt: 'asc' }, take: 300 })
  const reserved = await reservedIn(db, rows.flatMap((row) => row.zones.map(({ id }) => id)))
  const places = rows.map((row) => {
    const { id, name, about, addressLine, city, state, pincode, isOurs } = base(row)
    return {
      warehouse: { id, name, about, addressLine, city, state, pincode, isOurs },
      zones: row.zones.map((zone) => ({ id: zone.id, name: zone.name, goods: zone.goods as GoodsType[], ratePaise: zone.ratePaise, ...placeOf(zone), unitsFree: zone.units - unitsTaken(reserved.filter(({ zoneId }) => zoneId === zone.id), today(), null) }))
        .filter(({ kind, unitsFree }) => kind === 'storage' || unitsFree > 0),
    }
  })
  return places.filter(({ zones }) => zones.length)
}

/* ---------- Admin ---------- */

export async function listAll(): Promise<AdminWarehouseDto[]> {
  const rows = await db.warehouse.findMany({ include: { zones: true, contracts: { include: { order: true } } }, orderBy: { createdAt: 'desc' }, take: 1000 })
  const reserved = await reservedIn(db, rows.flatMap((row) => row.zones.map(({ id }) => id)))
  return rows.map((row) => ({
    ...base(row), units: row.zones.reduce((sum, { units }) => sum + units, 0),
    unitsReserved: row.zones.reduce((sum, { id }) => sum + unitsTaken(reserved.filter(({ zoneId }) => zoneId === id), today(), null), 0),
    contracts: row.contracts.filter(({ order }) => ['active', 'suspended', 'notice_given'].includes(order.status)).length,
  }))
}

/** The papers of the owner are checked at the sign-up. A warehouse is not approved before them. */
export async function decide(id: string, staffId: string, answer: { decision: 'approve' } | { decision: 'reject'; reason: string }) {
  const row = await db.warehouse.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Warehouse')
  const isApproved = answer.decision === 'approve'
  if (isApproved && row.ownerId && !(await db.partnerApplication.count({ where: { accountId: row.ownerId, service: 'warehousing', status: 'approved' } }))) {
    throw ApiError.conflict('Approve the papers of the owner first, under Partner Sign-ups.', 'PAPERS_NOT_APPROVED')
  }
  const { count } = await db.warehouse.updateMany({
    where: { id, approvalStatus: isApproved ? { not: 'approved' } : 'pending' },
    data: { approvalStatus: isApproved ? 'approved' : 'rejected', rejectionReason: isApproved ? '' : answer.reason, isActive: isApproved },
  })
  if (!count) throw ApiError.conflict('This was already answered. Switch an approved warehouse off instead.', 'ALREADY_ANSWERED')
  await recordAudit(staffId, `warehousing.warehouse.${answer.decision}`, 'warehouse', id, isApproved ? undefined : { reason: answer.reason })
  return listAll()
}
/** Off: sellers do not find it. Goods that are inside are still handled. */
export async function setActive(id: string, staffId: string, isActive: boolean) {
  const { count } = await db.warehouse.updateMany({ where: { id, approvalStatus: 'approved' }, data: { isActive } })
  if (!count) throw ApiError.conflict('Approve this warehouse first.', 'NOT_APPROVED')
  await recordAudit(staffId, 'warehousing.warehouse.active', 'warehouse', id, { isActive })
  return listAll()
}
/** A warehouse that Infinity runs itself. Its first manager gets an invitation. */
export async function addOurs(staffId: string, { managerName, managerPhone, ...input }: OwnWarehouseInput) {
  const { id } = await db.$transaction(async (tx) => {
    const row = await tx.warehouse.create({ data: { ...input, approvalStatus: 'approved', isActive: true } })
    await tx.warehouseStaff.create({ data: { warehouseId: row.id, name: managerName, phone: managerPhone, role: 'manager' } })
    return row
  })
  await recordAudit(staffId, 'warehousing.warehouse.create', 'warehouse', id)
  return listAll()
}

import type { z } from 'zod'
import { SILENT_MINUTES, type alarmCloseSchema, type AlarmDto, type RoomDto } from '@contracts/warehousing/work'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { hashToken, newToken } from '@/core/auth/tokens'
import type { Prisma, WarehouseZone } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { hoursAgo, later, tellSeller, tellWarehouse } from './common'
import { allocate, holdOrdersOf, retryHeld } from './orders.service'
import { lockProducts } from './stock'

/** Cold rooms: readings by a person or a sensor. Outside its range the goods inside are blocked until somebody checked them. */

type Scope = { sellerId: string } | { warehouseId: string }
const isCold = { minTenths: { not: null } }
const alarmDto = (row: Prisma.WarehouseAlarmGetPayload<{ include: { zone: true; warehouse: true } }>): AlarmDto => ({
  id: row.id, zoneName: row.zone.name, warehouseName: row.warehouse.name, kind: row.kind as AlarmDto['kind'], tenths: row.tenths, blocked: row.batchIds.length, acceptedAt: row.acceptedAt?.toISOString() ?? null, action: row.action, isSafe: row.isSafe,
  closedAt: row.closedAt?.toISOString() ?? null, createdAt: row.createdAt.toISOString(),
})

/** A seller reads the rooms of their own contracts, with every alarm since the contract began. */
export async function rooms(scope: Scope): Promise<RoomDto[]> {
  const contracts = 'sellerId' in scope ? await db.warehouseContract.findMany({ where: { sellerId: scope.sellerId, order: { status: { in: ['active', 'suspended', 'notice_given', 'ended'] } } } }) : []
  const zones = await db.warehouseZone.findMany({ where: { ...isCold, ...('sellerId' in scope ? { id: { in: contracts.map(({ zoneId }) => zoneId) } } : scope) }, include: { warehouse: true }, orderBy: { createdAt: 'asc' } })
  return Promise.all(zones.map(async (zone) => {
    const mine = contracts.filter(({ zoneId }) => zoneId === zone.id)
    const since = mine.map(({ createdAt }) => createdAt).sort((a, b) => a.getTime() - b.getTime())[0]
    const [readings, alarms] = await Promise.all([
      db.warehouseReading.findMany({ where: { zoneId: zone.id, createdAt: { gte: since && since > hoursAgo(24) ? since : hoursAgo(24) } }, orderBy: { createdAt: 'desc' }, take: 1_500 }),
      db.warehouseAlarm.findMany({ where: { zoneId: zone.id, ...(since ? { createdAt: { gte: since } } : {}) }, include: { zone: true, warehouse: true }, orderBy: { createdAt: 'desc' }, take: 500 }),
    ])
    const each = Math.ceil(readings.length / 100)
    const shown = readings.filter((_one, index) => index % each === 0).map(({ tenths, createdAt }) => ({ tenths, at: createdAt.toISOString() }))
    return {
      zoneId: zone.id, name: zone.name, warehouseName: zone.warehouse.name, minTenths: zone.minTenths!, maxTenths: zone.maxTenths!, hasSensor: zone.sensorKeyHash !== null, last: shown[0] ?? null, readings: shown.reverse(), alarms: alarms.map(alarmDto),
    }
  }))
}

const isOutside = ({ minTenths, maxTenths }: WarehouseZone, tenths: number) => tenths < minTenths! || tenths > maxTenths!

/** How the reason of an order begins that waits for this room. */
const heldBy = ({ name }: Pick<WarehouseZone, 'name'>) => `The cold room ${name} was at`

/** Blocks what is in the room. An alarm that is still open takes in what came later. */
async function raise(zone: WarehouseZone, tenths: number) {
  const inRoom = { quantity: { gt: 0 }, bin: { zoneId: zone.id } }
  const { isNew, batchIds } = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM warehouse_zones WHERE id = ${zone.id}::uuid FOR UPDATE`
    await lockProducts(tx, (await tx.warehouseStock.findMany({ where: inRoom })).map(({ productId }) => productId))
    const stock = await tx.warehouseStock.findMany({ where: inRoom, include: { batch: true } })
    const batchIds = [...new Set(stock.filter(({ batch }) => !batch.isBlocked).map(({ batchId }) => batchId))]
    await tx.warehouseBatch.updateMany({ where: { id: { in: batchIds } }, data: { isBlocked: true } })
    const open = await tx.warehouseAlarm.findFirst({ where: { zoneId: zone.id, kind: 'temperature', closedAt: null } })
    if (open && batchIds.length) await tx.warehouseAlarm.update({ where: { id: open.id }, data: { batchIds: [...open.batchIds, ...batchIds] } })
    if (!open) await tx.warehouseAlarm.create({ data: { warehouseId: zone.warehouseId, zoneId: zone.id, kind: 'temperature', tenths, batchIds } })
    return { isNew: !open, batchIds }
  })
  const reason = `${heldBy(zone)} ${tenths / 10} °C.`
  if (isNew) {
    tellWarehouse(zone.warehouseId, `alarm:${zone.id}:${Date.now()}`, 'Alarm in a cold room', reason)
    for (const { sellerId } of await db.warehouseContract.findMany({ where: { zoneId: zone.id, order: { status: { in: ['active', 'suspended', 'notice_given'] } } } })) tellSeller(sellerId, `alarm:${zone.id}:${Date.now()}`, 'Alarm in your cold room', `${reason} Your goods there are blocked until they are checked.`)
  }
  // Orders that already had these goods wait, and get others when they are tried again.
  later('holding the orders of a cold room', () => holdOrdersOf(batchIds, reason, zone.warehouseId))
}

async function read(zone: WarehouseZone, tenths: number, actorId?: string) {
  const last = await db.warehouseReading.findFirst({ where: { zoneId: zone.id }, orderBy: { createdAt: 'desc' } })
  // A sensor that sends too often does not fill the table.
  if (actorId || !last || last.tenths !== tenths || last.createdAt < new Date(Date.now() - 30_000)) await db.warehouseReading.create({ data: { zoneId: zone.id, tenths, actorId } })
  if (isOutside(zone, tenths)) await raise(zone, tenths)
}
const zoneOf = async (warehouseId: string, id: string) => {
  const zone = await db.warehouseZone.findFirst({ where: { id, warehouseId, ...isCold } })
  if (!zone) throw ApiError.notFound('Cold room')
  return zone
}
export async function readByHand(warehouseId: string, actorId: string, id: string, tenths: number) {
  await read(await zoneOf(warehouseId, id), tenths, actorId)
  return rooms({ warehouseId })
}

/** The key is shown once. A new key ends the old one. */
export async function makeKey(warehouseId: string, actorId: string, id: string) {
  await zoneOf(warehouseId, id)
  const key = newToken()
  await db.warehouseZone.update({ where: { id }, data: { sensorKeyHash: hashToken(key), sensorSince: new Date() } })
  await recordAudit(actorId, 'warehousing.sensor.key', 'warehouse_zone', id)
  return { key }
}
export async function readBySensor(key: string, tenths: number) {
  const zone = key ? await db.warehouseZone.findFirst({ where: { sensorKeyHash: hashToken(key), ...isCold } }) : null
  if (!zone) throw new ApiError(401, 'This key is not known.', 'UNAUTHORIZED')
  await read(zone, tenths)
}

export async function accept(warehouseId: string, actorId: string, id: string) {
  const { count } = await db.warehouseAlarm.updateMany({ where: { id, warehouseId, acceptedAt: null, closedAt: null }, data: { acceptedAt: new Date(), acceptedBy: actorId } })
  if (!count) throw ApiError.conflict('Somebody already takes care of this alarm.', 'ALREADY_ANSWERED')
  return rooms({ warehouseId })
}
/** The person who took the alarm says what was done, and whether the goods are still good. */
export async function close(warehouseId: string, actorId: string, id: string, { action, isSafe }: z.infer<typeof alarmCloseSchema>) {
  const alarm = await db.warehouseAlarm.findFirst({ where: { id, warehouseId }, include: { zone: true } })
  if (!alarm) throw ApiError.notFound('Alarm')
  if (!alarm.acceptedAt) throw ApiError.conflict('Accept the alarm first.', 'NOT_ACCEPTED')
  const last = await db.warehouseReading.findFirst({ where: { zoneId: alarm.zoneId }, orderBy: { createdAt: 'desc' } })
  if (alarm.kind === 'temperature' && last && isOutside(alarm.zone, last.tenths)) throw ApiError.conflict('The room is still outside its range. Enter a new reading when it is right again.', 'STILL_OUTSIDE')
  if (alarm.kind === 'silent' && last && last.createdAt < alarm.createdAt) throw ApiError.conflict('Enter a reading first.', 'STILL_SILENT')
  const sellers = await db.$transaction(async (tx) => {
    const batches = await tx.warehouseBatch.findMany({ where: { id: { in: alarm.batchIds } }, include: { product: true } })
    await lockProducts(tx, batches.map(({ productId }) => productId))
    const { count } = await tx.warehouseAlarm.updateMany({ where: { id, closedAt: null }, data: { closedAt: new Date(), action, isSafe } })
    if (!count) throw ApiError.conflict('This alarm is already closed.', 'ALREADY_ANSWERED')
    if (isSafe) {
      // The same batch can lie in another room whose alarm is still open. It stays blocked, and that alarm takes it over.
      const open = await tx.warehouseAlarm.findMany({ where: { kind: 'temperature', closedAt: null, id: { not: id } } })
      const there = await tx.warehouseStock.findMany({
        where: { batchId: { in: alarm.batchIds }, quantity: { gt: 0 }, bin: { zoneId: { in: open.map(({ zoneId }) => zoneId) } } }, include: { bin: true },
      })
      for (const other of open) {
        const taken = there.filter(({ bin }) => bin.zoneId === other.zoneId).map(({ batchId }) => batchId)
        if (taken.length) await tx.warehouseAlarm.update({ where: { id: other.id }, data: { batchIds: [...new Set([...other.batchIds, ...taken])] } })
      }
      const isStillBlocked = new Set(there.map(({ batchId }) => batchId))
      await tx.warehouseBatch.updateMany({ where: { id: { in: alarm.batchIds.filter((one) => !isStillBlocked.has(one)) } }, data: { isBlocked: false } })
    }
    return [...new Set(batches.map(({ product }) => product.sellerId))]
  })
  await recordAudit(actorId, 'warehousing.alarm.close', 'warehouse_alarm', id, { action, isSafe })
  for (const sellerId of sellers) {
    tellSeller(sellerId, `${id}:closed`, isSafe ? 'Your cold goods are free again' : 'Your cold goods stay blocked', action)
    if (isSafe) later('trying the held orders again', () => retryHeld(sellerId))
  }
  // These waited for the warehouse, so nobody else tries them again.
  if (isSafe && alarm.kind === 'temperature') {
    later('trying the orders of a cold room again', async () => {
      const waiting = await db.warehouseOrder.findMany({ where: { warehouseId, heldFor: 'warehouse', holdReason: { startsWith: heldBy(alarm.zone) }, order: { status: 'on_hold' } }, orderBy: { createdAt: 'asc' }, take: 100 })
      for (const { orderId } of waiting) await allocate(orderId)
    })
  }
  return rooms({ warehouseId })
}

/** A sensor that says nothing is an alarm of its own. */
export async function watchSensors() {
  const limit = new Date(Date.now() - SILENT_MINUTES * 60_000)
  for (const zone of await db.warehouseZone.findMany({ where: { ...isCold, isActive: true, sensorSince: { lt: limit } } })) {
    const [heard, open] = await Promise.all([
      db.warehouseReading.count({ where: { zoneId: zone.id, createdAt: { gte: limit } } }), db.warehouseAlarm.count({ where: { zoneId: zone.id, kind: 'silent', closedAt: null } }),
    ])
    if (heard || open) continue
    await db.warehouseAlarm.create({ data: { warehouseId: zone.warehouseId, zoneId: zone.id, kind: 'silent' } })
    tellWarehouse(zone.warehouseId, `silent:${zone.id}:${Date.now()}`, 'A sensor is silent', `${zone.name} has sent nothing for ${SILENT_MINUTES} minutes. Measure it by hand.`)
  }
}

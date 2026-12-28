import type { SafetyReport, SafetyReportInput } from '@contracts/pet-care/shop'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { readSealed, sealed } from './pets.service'
import { find, getOrder } from './shop.orders'
import { statusOf } from './shop.view'

/** A pet became ill, or something broke. Our team looks for others with the same batch and can stop it. */

const MAX_REPORTS = 10
/** The owner has it, or had it. */
const arrived = ['delivered', 'return_requested', 'returned', 'completed']

export async function report(customerId: string, id: string, { lineId, kind, note, photos }: SafetyReportInput) {
  const row = await find(id, { customerId })
  if (!arrived.includes(statusOf(row)) || !row.deliveredAt) throw ApiError.conflict('You can report a problem once the order has arrived.', 'NOT_DELIVERED')
  if (!row.lines.some((one) => one.id === lineId)) throw ApiError.validation({ lineId: 'Choose a product of this order.' })
  if ((await db.petSafetyReport.count({ where: { orderId: id } })) >= MAX_REPORTS) throw ApiError.conflict('Our team has your reports already.', 'TOO_MANY_REPORTS')
  await db.petSafetyReport.create({ data: { orderId: id, lineId, kind, note: sealed(note), photos } })
  return getOrder(id, { customerId })
}

const parts = {
  shopOrder: { include: { provider: true, pet: true } }, line: { include: { batches: { include: { batch: true } } } },
} satisfies Prisma.PetSafetyReportInclude
type Row = Prisma.PetSafetyReportGetPayload<{ include: typeof parts }>

async function toDtos(rows: Row[]): Promise<SafetyReport[]> {
  const codes = rows.flatMap(({ line }) => line.batches.map(({ batch }) => batch))
  // The same batch can be at several sellers.
  const same = await db.petShopBatch.findMany({
    where: { variantId: { in: codes.map(({ variantId }) => variantId) }, code: { in: codes.map(({ code }) => code) } },
    include: { lines: { include: { line: { include: { safetyReports: true } } } } },
  })
  return rows.map((row) => {
    const { shopOrder: order, line } = row
    const batches = [...new Map(line.batches.map(({ batch }) => [batch.id, batch])).values()]
    return {
      id: row.id, orderId: row.orderId, kind: row.kind as SafetyReport['kind'], note: readSealed(row.note), photos: row.photos, product: line.name, variant: line.variant,
      seller: { name: order.provider.name, phone: order.provider.phone }, customer: { name: order.customerName, phone: order.customerPhone }, pet: order.pet.name,
      batches: batches.map(({ id, variantId, code, isStopped }) => {
        const sold = same.filter((one) => one.variantId === variantId && one.code === code).flatMap(({ lines }) => lines.map((one) => one.line))
        const reports = sold.flatMap(({ safetyReports }) => safetyReports.map((one) => one.id))
        return {
          id, code, isStopped, others: new Set(sold.map(({ orderId }) => orderId).filter((one) => one !== row.orderId)).size,
          reports: new Set(reports.filter((one) => one !== row.id)).size,
        }
      }),
      status: row.status as SafetyReport['status'], resolution: row.resolution, createdAt: row.createdAt.toISOString(),
    }
  })
}

export const listReports = async () => toDtos(await db.petSafetyReport.findMany({ include: parts, orderBy: { createdAt: 'desc' }, take: 300 }))

export async function closeReport(staffId: string, id: string, resolution: string) {
  const { count } = await db.petSafetyReport.updateMany({ where: { id, status: 'open' }, data: { status: 'closed', resolution, handledBy: staffId, closedAt: new Date() } })
  const row = await db.petSafetyReport.findUnique({ where: { id }, include: parts })
  if (!row) throw ApiError.notFound('Report')
  if (!count) throw ApiError.conflict('This is already closed.', 'CLOSED')
  await recordAudit(staffId, 'pet-care.safety.close', 'pet_safety_report', id, { resolution })
  return (await toDtos([row]))[0]!
}

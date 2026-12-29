import type { z } from 'zod'
import type { JobDto, JobInput, JobState, JobWork, sampleAnswerSchema, sampleSchema } from '@contracts/warehousing/work'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { dateOf, dayOf, later, newCode, tellSeller, tellWarehouse } from './common'
import { retryHeld } from './orders.service'
import { picksFrom } from './rules'
import { binFor, freeStock, isNewScan, lockProducts, post } from './stock'

/** Packing work: sets made of other products, and labels. It starts when the seller approved a sample and its price. */

type Scope = { sellerId: string } | { warehouseId: string }
const parts = { warehouse: true, seller: true, product: true, batch: true, parts: { include: { product: true } } } as const satisfies Prisma.WarehouseJobInclude
type Row = Prisma.WarehouseJobGetPayload<{ include: typeof parts }>
const dto = (row: Row): JobDto => ({
  id: row.id, code: row.code, kind: row.kind as JobDto['kind'], status: row.status as JobState, warehouse: { id: row.warehouseId, name: row.warehouse.name }, sellerName: row.seller.businessName, sku: row.product.sku, name: row.product.name, batch: row.batch?.code ?? '', quantity: row.quantity,
  made: row.made, damaged: row.damaged, instruction: row.instruction, labelText: row.labelText, labelExpiry: row.batch?.expiresOn ? dayOf(row.batch.expiresOn) : null, samplePhoto: row.samplePhoto, pricePaise: row.pricePaise, answerNote: row.answerNote,
  parts: row.parts.map(({ product, quantity }) => ({ sku: product.sku, name: product.name, quantity })), createdAt: row.createdAt.toISOString(),
})
export const list = async (scope: Scope) => (await db.warehouseJob.findMany({ where: scope, include: parts, orderBy: { createdAt: 'desc' }, take: 300 })).map(dto)
async function find(scope: Scope, id: string) {
  const row = await db.warehouseJob.findFirst({ where: { id, ...scope }, include: parts })
  if (!row) throw ApiError.notFound('Job')
  return row
}
export const get = async (scope: Scope, id: string) => dto(await find(scope, id))

export async function request(sellerId: string, actorId: string, { scanId, parts: wanted, labelExpiry, ...input }: JobInput) {
  const contract = await db.warehouseContract.findFirst({ where: { sellerId, warehouseId: input.warehouseId, zone: { kind: 'storage' }, order: { status: { in: ['active', 'notice_given'] } } }, orderBy: { createdAt: 'asc' } })
  if (!contract) throw ApiError.conflict('You have no running contract in this warehouse.', 'CONTRACT_NOT_ACTIVE')
  const products = await db.warehouseProduct.findMany({ where: { sellerId, id: { in: [input.productId, ...wanted.map(({ productId }) => productId)] } } })
  const product = products.find(({ id }) => id === input.productId)
  if (!product || products.length !== wanted.length + 1) throw ApiError.validation({ parts: 'Choose only your own products.' })
  const isLabel = input.kind === 'label'
  if (isLabel) {
    const batch = await db.warehouseBatch.findFirst({ where: { id: input.batchId!, productId: product.id } })
    if (!batch) throw ApiError.validation({ batchId: 'Choose a batch of this product.' })
    // An expiry is never changed, covered or left out.
    if ((batch.expiresOn && dayOf(batch.expiresOn)) !== labelExpiry) throw ApiError.conflict(batch.expiresOn ? `This batch expires on ${dayOf(batch.expiresOn)}. The label must say the same.` : 'This batch has no expiry date, so the label cannot have one.', 'EXPIRY_CHANGED')
  } else {
    const expiring = products.find(({ id, hasExpiry }) => id !== product.id && hasExpiry)
    if (expiring && !product.hasExpiry) throw ApiError.validation({ productId: `${expiring.sku} has an expiry date, so the set needs one too. Change the product first.` })
  }
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    const job = await tx.warehouseJob.create({ data: { ...input, batchId: isLabel ? input.batchId : null, labelText: isLabel ? input.labelText : '', code: newCode('J'), sellerId, contractId: contract.orderId } })
    if (!isLabel) await tx.warehouseJobPart.createMany({ data: wanted.map((part) => ({ ...part, jobId: job.id })) })
  })
  tellWarehouse(input.warehouseId, scanId, 'New packing job', `${input.quantity} × ${product.sku}`)
  return list({ sellerId })
}

const change = async (id: string, from: JobState[], data: Prisma.WarehouseJobUpdateManyMutationInput) => {
  const { count } = await db.warehouseJob.updateMany({ where: { id, status: { in: from } }, data })
  if (!count) throw ApiError.conflict('This job is at another step now. Please refresh.', 'JOB_CHANGED')
}
/** A photo of the first piece, and the price for each. */
export async function sample(warehouseId: string, id: string, { photo, pricePaise }: z.infer<typeof sampleSchema>) {
  const { sellerId, code } = await find({ warehouseId }, id)
  await change(id, ['requested', 'sample'], { status: 'sample', samplePhoto: photo, pricePaise })
  tellSeller(sellerId, `${id}:sample`, `Look at the sample of ${code}`, 'The work starts when you approve it.')
  return get({ warehouseId }, id)
}
export async function answer(sellerId: string, actorId: string, id: string, { isApproved, expectedPricePaise, note }: z.infer<typeof sampleAnswerSchema>) {
  const { warehouseId, code, samplePhoto, pricePaise } = await find({ sellerId }, id)
  if (isApproved && pricePaise !== expectedPricePaise) throw ApiError.conflict('The price has changed. Please read it again.', 'PRICE_CHANGED')
  const { count } = await db.warehouseJob.updateMany({ where: { id, status: 'sample', samplePhoto, pricePaise }, data: { status: isApproved ? 'approved' : 'requested', answerNote: note } })
  if (!count) throw ApiError.conflict('This job is at another step now. Please refresh.', 'JOB_CHANGED')
  await recordAudit(actorId, 'warehousing.job.answer', 'warehouse_job', id, { isApproved, pricePaise, samplePhoto })
  tellWarehouse(warehouseId, `${id}:answer:${samplePhoto}`, isApproved ? `The sample of ${code} is approved` : `The sample of ${code} has to change`, note)
  return get({ sellerId }, id)
}
/** Before the work a job is cancelled. After it began, it ends with what is finished. */
export async function stop(scope: Scope, actorId: string, id: string, reason: string) {
  const { made, damaged, sellerId, warehouseId, code } = await find(scope, id)
  const hasBegun = made + damaged > 0
  if (hasBegun && 'sellerId' in scope) throw ApiError.conflict('The work has begun. Please talk to the warehouse.', 'JOB_CHANGED')
  const { count } = await db.warehouseJob.updateMany({ where: { id, made, damaged, status: { in: ['requested', 'sample', 'approved'] } }, data: { status: hasBegun ? 'done' : 'cancelled', answerNote: reason } })
  if (!count) throw ApiError.conflict('This job is at another step now. Please refresh.', 'JOB_CHANGED')
  await recordAudit(actorId, 'warehousing.job.stop', 'warehouse_job', id, { reason })
  if ('sellerId' in scope) tellWarehouse(warehouseId, `${id}:stop`, `${code} is cancelled`, reason)
  else tellSeller(sellerId, `${id}:stop`, `${code} has ended early`, reason)
  return get(scope, id)
}

/** What is finished now. For a set each part leaves the stock by its exact number, also for the ones that broke. */
export async function work(warehouseId: string, actorId: string, id: string, { scanId, made, damaged, bin: code }: JobWork) {
  const seen = await find({ warehouseId }, id)
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    await lockProducts(tx, [seen.productId, ...seen.parts.map(({ productId }) => productId)])
    await tx.$queryRaw`SELECT id FROM warehouse_jobs WHERE id = ${id}::uuid FOR UPDATE`
    const job = await tx.warehouseJob.findUniqueOrThrow({ where: { id }, include: parts })
    if (job.status !== 'approved') throw ApiError.conflict('The seller has to approve the sample first.', 'NOT_APPROVED')
    if (made > job.quantity - job.made) throw ApiError.conflict(`Only ${job.quantity - job.made} are left to do.`, 'TOO_MANY')
    if (job.kind === 'set') {
      if (!code) throw ApiError.validation({ bin: 'Scan the bin for the sets.' })
      const needs = job.parts.map(({ id: lineId, productId, quantity }) => ({ lineId, productId, quantity: quantity * (made + damaged) }))
      const free = await freeStock(tx, needs.map(({ productId }) => productId), [warehouseId])
      const picks = picksFrom(needs, free)
      if (!picks) {
        const short = job.parts.filter((_part, index) => !picksFrom([needs[index]!], free)).map(({ product }) => product.sku)
        throw ApiError.conflict(`Not enough free stock of ${short.join(', ')}.`, 'NOT_ENOUGH')
      }
      const shared = { warehouseId, note: job.code, actorId } as const
      for (const { lineId, stockId, batchId, quantity } of picks) {
        const { binId } = await tx.warehouseStock.findUniqueOrThrow({ where: { id: stockId } })
        await post(tx, { ...shared, productId: needs.find((need) => need.lineId === lineId)!.productId, batchId, state: 'good', fromBinId: binId, quantity, reason: 'packed' })
      }
      // A set expires with the first of its parts.
      const expiresOn = picks.flatMap(({ stockId }) => free.find((one) => one.stockId === stockId)?.expiresOn ?? []).sort()[0]
      const batchCode = expiresOn ? `EXP-${expiresOn}` : ''
      const batch = await tx.warehouseBatch.upsert({
        where: { productId_code: { productId: job.productId, code: batchCode } }, create: { productId: job.productId, code: batchCode, expiresOn: expiresOn ? dateOf(expiresOn) : null }, update: {},
      })
      const bin = await binFor(tx, warehouseId, code, job.product, made + damaged)
      for (const [state, quantity] of [['good', made], ['damaged', damaged]] as const) if (quantity) await post(tx, { ...shared, productId: job.productId, batchId: batch.id, state, toBinId: bin.id, quantity, reason: 'made' })
    }
    await tx.warehouseJobWork.create({ data: { jobId: id, made, damaged, actorId } })
    await tx.warehouseJob.update({ where: { id }, data: { made: { increment: made }, damaged: { increment: damaged }, ...(job.made + made === job.quantity ? { status: 'done' } : {}) } })
  })
  const after = await find({ warehouseId }, id)
  if (after.status === 'done') {
    tellSeller(after.sellerId, `${id}:done`, `${after.code} is finished`, `${after.made} × ${after.product.sku}`)
    later('trying the held orders again', () => retryHeld(after.sellerId))
  }
  return dto(after)
}

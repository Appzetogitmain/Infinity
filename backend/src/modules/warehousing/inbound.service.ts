import {
  ANSWER_HOURS, type CountLine, type InboundDto, type InboundInput, type InboundState, type PutAway,
} from '@contracts/warehousing'
import { db } from '@/config/database'
import { changeOrderStatus, createOrder } from '@/core/orders/orders.service'
import type { Prisma, WarehouseSeller } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { alreadyMoved, dateOf, dayOf, history, hoursAgo, later, module, shortCode, tellSeller, tellWarehouse, today, type Tx } from './common'
import { retryHeld } from './orders.service'
import { binFor, isCodeOf, isNewScan, lockProducts, post } from './stock'
import { inboundFlow as flow } from './warehousing.flow'

/** Goods that arrive: planned by the seller, then counted, agreed and put into bins. */

export type Scope = { sellerId: string } | { warehouseId: string }
const parts = { order: { include: { events: true } }, warehouse: true, seller: true, contract: true, lines: { include: { product: true } } } as const satisfies Prisma.WarehouseInboundInclude
type Row = Prisma.WarehouseInboundGetPayload<{ include: typeof parts }>

async function find(scope: Partial<{ sellerId: string; warehouseId: string }>, id: string) {
  const row = await db.warehouseInbound.findFirst({ where: { orderId: id, ...scope }, include: parts })
  if (!row) throw ApiError.notFound('Arrival')
  return row
}

/** Planned and counted for each product, whatever the batches are. */
function productsOf(lines: Row['lines']): InboundDto['products'] {
  const found = new Map<string, InboundDto['products'][number]>()
  for (const { productId, product, planned, good, damaged } of lines) {
    const one = found.get(productId) ?? { productId, sku: product.sku, name: product.name, planned: 0, good: 0, damaged: 0, difference: 0 }
    const next = { ...one, planned: one.planned + planned, good: one.good + good, damaged: one.damaged + damaged }
    found.set(productId, { ...next, difference: next.good + next.damaged - next.planned })
  }
  return [...found.values()]
}

async function dto(row: Row, withBins = false): Promise<InboundDto> {
  const counted = row.lines.filter(({ batchId }) => batchId !== null)
  const batches = counted.length ? await db.warehouseBatch.findMany({ where: { id: { in: counted.map(({ batchId }) => batchId!) } } }) : []
  const bins = withBins ? await suggestions(row) : new Map<string, string[]>()
  return {
    id: row.orderId, code: shortCode('IN', row.orderId), status: row.order.status as InboundState, contractId: row.contractId, warehouse: { id: row.warehouseId, name: row.warehouse.name }, sellerName: row.seller.businessName,
    expectedAt: row.expectedAt.toISOString(), arrivedAt: row.arrivedAt?.toISOString() ?? null, checkedAt: row.checkedAt?.toISOString() ?? null, vehicle: row.vehicle, note: row.note, answerNote: row.answerNote, products: productsOf(row.lines),
    counted: counted.map(({ id, productId, product, batchId, good, damaged, goodPlaced, damagedPlaced, photos }) => {
      const batch = batches.find((one) => one.id === batchId)
      return {
        id, sku: product.sku, name: product.name, batch: batch?.code ?? '', expiresOn: batch?.expiresOn ? dayOf(batch.expiresOn) : null, good, damaged, goodPlaced, damagedPlaced, photos, suggestedBins: bins.get(productId) ?? [],
      }
    }),
    createdAt: row.createdAt.toISOString(), history: history(row.order.events),
  }
}

/** First the bins that already hold the product, then empty ones in the zone of the contract. */
async function suggestions(row: Row) {
  const [bins, stock] = await Promise.all([
    db.warehouseBin.findMany({ where: { warehouseId: row.warehouseId, isActive: true } }), db.warehouseStock.findMany({ where: { warehouseId: row.warehouseId, quantity: { gt: 0 } } }),
  ])
  const full = new Set(stock.map(({ binId }) => binId))
  const empty = bins.filter(({ id, zoneId }) => zoneId === row.contract.zoneId && !full.has(id)).map(({ code }) => code).sort()
  return new Map(row.lines.map(({ productId }) => {
    const holds = new Set(stock.filter((one) => one.productId === productId).map(({ binId }) => binId))
    return [productId, [...bins.filter(({ id }) => holds.has(id)).map(({ code }) => code).sort(), ...empty].slice(0, 3)] as const
  }))
}

export const list = async (scope: Scope) => Promise.all((await db.warehouseInbound.findMany({ where: scope, include: parts, orderBy: { createdAt: 'desc' }, take: 300 })).map((row) => dto(row)))
export async function get(scope: Scope, id: string) {
  const row = await find(scope, id)
  return dto(row, 'warehouseId' in scope && row.order.status === 'put_away')
}

const move = (id: string, to: InboundState, actorId?: string, reason?: string, save?: (tx: Tx) => Promise<Prisma.WarehouseInboundUpdateInput | void>, from?: InboundState) =>
  changeOrderStatus({
    module, flow, id, to, actorId, reason,
    alsoSave: async (tx, before) => {
      // The flow also allows this step from elsewhere. A page that was not refreshed must not count twice, or close an arrival without goods.
      if (from && before.status !== from) throw ApiError.conflict('This arrival was just updated. Please refresh.', 'ORDER_CHANGED')
      const data = await save?.(tx)
      if (data) await tx.warehouseInbound.update({ where: { orderId: id }, data })
    },
  })

/* ---------- The seller ---------- */

export async function plan(seller: WarehouseSeller, { contractId, expectedAt, lines, ...input }: InboundInput, key: string) {
  const contract = await db.warehouseContract.findFirst({ where: { orderId: contractId, sellerId: seller.id }, include: { order: true, zone: true } })
  if (!contract) throw ApiError.notFound('Contract')
  if (!['active', 'notice_given'].includes(contract.order.status)) throw ApiError.conflict('Goods can be sent only while the contract runs.', 'CONTRACT_NOT_ACTIVE')
  if (contract.zone.kind !== 'storage') throw ApiError.conflict('This is rented space. You bring and fetch the goods there yourself.', 'RENTED_SPACE')
  const arrival = new Date(expectedAt)
  if (arrival < hoursAgo(1)) throw ApiError.validation({ expectedAt: 'Choose a time that is still to come.' })
  if (today(arrival) < dayOf(contract.startDay)) throw ApiError.validation({ expectedAt: 'The contract has not started on that day.' })
  const products = await db.warehouseProduct.findMany({ where: { id: { in: lines.map(({ productId }) => productId) }, sellerId: seller.id, isActive: true } })
  if (products.length !== lines.length) throw ApiError.validation({ lines: 'Choose only your own active products.' })
  const refused = products.find(({ goodsType }) => !contract.zone.goods.includes(goodsType))
  if (refused) throw ApiError.validation({ lines: `The zone of this contract does not accept ${refused.sku}.` })
  const { id } = await createOrder({
    module, flow, customerId: seller.accountId, totalPaise: 0, idempotencyKey: key,
    alsoSave: async (tx, order) => {
      await tx.warehouseInbound.create({ data: { ...input, orderId: order.id, contractId, expectedAt: arrival, warehouseId: contract.warehouseId, sellerId: seller.id } })
      await tx.warehouseInboundLine.createMany({ data: lines.map(({ productId, quantity }) => ({ inboundId: order.id, productId, planned: quantity })) })
    },
  })
  tellWarehouse(contract.warehouseId, id, 'Goods are announced', `${seller.businessName}, ${lines.length} products.`)
  return get({ sellerId: seller.id }, id)
}

export async function cancel(sellerId: string, actorId: string, id: string, reason: string) {
  await find({ sellerId }, id)
  await move(id, 'cancelled', actorId, reason)
  return get({ sellerId }, id)
}

const recount = (tx: Tx, id: string) => tx.warehouseInboundLine.deleteMany({ where: { inboundId: id, batchId: { not: null } } })

/** The seller agrees with what was counted, or wants it counted again. */
export async function answer(sellerId: string, actorId: string, id: string, isAgreed: boolean, note: string) {
  const { warehouseId } = await find({ sellerId }, id)
  await move(id, isAgreed ? 'put_away' : 'checking', actorId, note || undefined, async (tx) => {
    if (!isAgreed) await recount(tx, id)
    return { answerNote: note, ...(isAgreed ? {} : { checkedAt: null }) }
  }, 'difference_found')
  tellWarehouse(warehouseId, id, isAgreed ? 'The seller agrees with the count' : 'The seller wants a recount', note || shortCode('IN', id))
  if (isAgreed) await closeWhenPlaced(id)
  return get({ sellerId }, id)
}

/* ---------- The warehouse ---------- */

export async function arrive(warehouseId: string, actorId: string, id: string) {
  await find({ warehouseId }, id)
  await move(id, 'arrived', actorId, undefined, async () => ({ arrivedAt: new Date() }))
  return get({ warehouseId }, id)
}
export async function startCheck(warehouseId: string, actorId: string, id: string) {
  await find({ warehouseId }, id)
  await move(id, 'checking', actorId, undefined, undefined, 'arrived')
  return get({ warehouseId }, id)
}

/** Adds what was counted. The person does not have to know what was planned: the difference shows at the end. */
export async function count(warehouseId: string, actorId: string, id: string, { scanId, code, batch, expiresOn, good, damaged, photos, tenths }: CountLine) {
  const { sellerId } = await find({ warehouseId }, id)
  const product = (await db.warehouseProduct.findMany({ where: { sellerId } })).find((one) => isCodeOf(one, code))
  if (!product) throw ApiError.conflict('This seller has no product with this code.', 'UNKNOWN_CODE')
  if (product.hasExpiry && !expiresOn) throw ApiError.validation({ expiresOn: 'Enter the expiry date on the pack.' })
  if (expiresOn && expiresOn <= today() && good) throw ApiError.validation({ expiresOn: 'This has expired. Count it as damaged.' })
  if (product.maxTenths !== null && good) {
    if (tenths === null) throw ApiError.validation({ tenths: 'Measure the temperature of these goods.' })
    // Counted as damaged they wait for the answer of the seller, and no order gets them.
    if (tenths > product.maxTenths) throw ApiError.validation({ tenths: `Too warm: at most ${product.maxTenths / 10} °C. Count them as damaged, and the seller decides.` })
  }
  const batchCode = batch || (product.hasExpiry ? `EXP-${expiresOn}` : '')
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    // Finishing the check at the same moment waits for this count.
    await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`
    if (!(await tx.warehouseInbound.count({ where: { orderId: id, order: { status: 'checking' } } }))) throw ApiError.conflict('This arrival is not being checked now.', 'NOT_CHECKING')
    await lockProducts(tx, [product.id])
    const expiry = product.hasExpiry && expiresOn ? dateOf(expiresOn) : null
    const saved = await tx.warehouseBatch.upsert({ where: { productId_code: { productId: product.id, code: batchCode } }, create: { productId: product.id, code: batchCode, expiresOn: expiry }, update: {} })
    if ((saved.expiresOn && dayOf(saved.expiresOn)) !== (expiry && dayOf(expiry))) {
      throw ApiError.validation({ expiresOn: `Batch ${batchCode} expires on ${saved.expiresOn ? dayOf(saved.expiresOn) : 'no date'}. Check the pack.` })
    }
    const key = { inboundId_batchId: { inboundId: id, batchId: saved.id } }
    const before = await tx.warehouseInboundLine.findUnique({ where: key })
    await tx.warehouseInboundLine.upsert({
      where: key, create: { inboundId: id, productId: product.id, batchId: saved.id, good, damaged, photos },
      update: { good: { increment: good }, damaged: { increment: damaged }, photos: [...(before?.photos ?? []), ...photos].slice(0, 10) },
    })
  })
  return get({ warehouseId }, id)
}

/** Everything is counted. A difference goes to the seller, otherwise the goods can be put away. */
export async function finishCheck(warehouseId: string, actorId: string, id: string) {
  const { sellerId } = await find({ warehouseId }, id)
  const isDifferent = async (tx: Tx) => {
    const lines = await tx.warehouseInboundLine.findMany({ where: { inboundId: id }, include: { product: true } })
    return productsOf(lines).some(({ difference, damaged }) => difference !== 0 || damaged > 0)
  }
  const to = (await isDifferent(db)) ? 'difference_found' : 'put_away'
  await move(id, to, actorId, undefined, async (tx) => {
    // One more item was counted a moment ago.
    if ((await isDifferent(tx)) !== (to === 'difference_found')) throw ApiError.conflict('The count just changed. Look at it again.', 'COUNT_CHANGED')
    return { checkedAt: new Date() }
  })
  if (to === 'difference_found') tellSeller(sellerId, id, 'Your goods differ from the plan', `Look at the count and answer within ${ANSWER_HOURS} hours.`)
  return get({ warehouseId }, id)
}

/** Goes on with what was counted, when the seller has not answered in time. */
export async function goOn(warehouseId: string, actorId: string, id: string) {
  const { checkedAt } = await find({ warehouseId }, id)
  if (!checkedAt || checkedAt > hoursAgo(ANSWER_HOURS)) throw ApiError.conflict(`The seller has ${ANSWER_HOURS} hours to answer.`, 'SELLER_FIRST')
  await move(id, 'put_away', actorId, 'The seller did not answer in time.')
  await closeWhenPlaced(id)
  return get({ warehouseId }, id)
}
export async function reject(warehouseId: string, actorId: string, id: string, reason: string) {
  const { sellerId } = await find({ warehouseId }, id)
  await move(id, 'rejected', actorId, reason)
  tellSeller(sellerId, id, 'Your goods were refused', reason)
  return get({ warehouseId }, id)
}

export async function putAway(warehouseId: string, actorId: string, id: string, { scanId, lineId, bin: code, quantity, state }: PutAway) {
  const { lines, order } = await find({ warehouseId }, id)
  const line = lines.find((one) => one.id === lineId)
  if (!line?.batchId) throw ApiError.notFound('Counted product')
  if (order.status === 'closed') return get({ warehouseId }, id) // a scan that is sent again
  if (order.status !== 'put_away') throw ApiError.conflict('Finish the check first.', 'NOT_CHECKED')
  const { batchId, product } = line
  await db.$transaction(async (tx) => {
    if (!(await isNewScan(tx, scanId, actorId))) return
    await lockProducts(tx, [product.id])
    const now = await tx.warehouseInboundLine.findUniqueOrThrow({ where: { id: lineId } })
    const open = state === 'good' ? now.good - now.goodPlaced : now.damaged - now.damagedPlaced
    if (quantity > open) throw ApiError.conflict(`Only ${open} are left to put away.`, 'TOO_MANY_PLACED')
    const bin = await binFor(tx, warehouseId, code, product, quantity)
    await post(tx, { warehouseId, productId: product.id, batchId, state, toBinId: bin.id, quantity, reason: 'received', orderId: id, actorId })
    await tx.warehouseInboundLine.update({ where: { id: lineId }, data: state === 'good' ? { goodPlaced: { increment: quantity } } : { damagedPlaced: { increment: quantity } } })
  })
  await closeWhenPlaced(id)
  return get({ warehouseId }, id)
}

/** The last item is in its bin, so the seller gets the receipt. Orders that waited for these goods are tried again. */
export async function closeWhenPlaced(id: string) {
  const row = await db.warehouseInbound.findUniqueOrThrow({ where: { orderId: id }, include: { order: true, lines: true } })
  if (row.order.status !== 'put_away' || row.lines.some(({ good, goodPlaced, damaged, damagedPlaced }) => good !== goodPlaced || damaged !== damagedPlaced)) return
  await move(id, 'closed').then(() => {
    tellSeller(row.sellerId, id, 'Your goods are in stock', shortCode('IN', id))
    later('trying the held orders again', () => retryHeld(row.sellerId))
  }).catch(alreadyMoved)
}

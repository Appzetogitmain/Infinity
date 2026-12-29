import type { AskReview, ClaimDto, MakeClaim } from '@contracts/laundry'
import type { AdminClaim, DecideClaim } from '@contracts/laundry/admin'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { createOrder } from '@/core/orders/orders.service'
import { postEntry } from '@/core/payments/wallet'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { openClaim } from './claims.open'
import { laundryFlow } from './laundry.flow'
import { firstWindow, HOUR, WINDOW, windowStart } from './rules'
import { getSettings } from './settings.service'
import { timesOf, withShop } from './shops.service'
import { canReview, caseParts, claimDto, findOrder, keptOf, MODULE, newNumber, peopleOf, personOf, refuse } from './store'
import { tellAccount, tellCustomer, tellShop } from './tell'

/** Problems with an order: what happened, who looks at it, and how it ends. */

const parts = { ...caseParts, order: { include: { order: true, shop: true } } } as const satisfies Prisma.LaundryClaimInclude

export async function make(customerId: string, orderId: string, input: MakeClaim): Promise<ClaimDto> {
  const row = await findOrder({ order: { customerId } }, orderId)
  const settings = await getSettings()
  const end = row.order.events.findLast(({ toStatus }) => ['delivered', 'completed', 'returned'].includes(toStatus))
  if (!end && !['ready', 'out_for_delivery'].includes(row.order.status)) throw refuse('Tell the shop first: your things are still there.', 'TOO_EARLY')
  if (end && settings.claimHours && Date.now() - end.createdAt.getTime() > settings.claimHours * HOUR) throw refuse(`A problem can be reported within ${settings.claimHours} hours. Please contact support.`, 'TOO_LATE')
  if (input.itemIds.some((id) => !row.items.some((item) => item.id === id))) throw ApiError.notFound('Item')
  if (row.claims.filter(({ status }) => status === 'open' || status === 'checking').length >= 3) throw refuse('We already look at your reports for this order.', 'TOO_MANY')
  const claim = await openClaim({ orderId, customerId, ...input })
  tellShop(row.shopId, orderId, 'A customer reports a problem', `Order ${row.number}, case ${claim.number}. Please answer today.`)
  return claimDto(claim, row.number)
}

/** Once for each case. It is a new case that names the first, so what was decided and paid stays as it was. */
export async function askReview(customerId: string, id: string, { reason, photos }: AskReview): Promise<ClaimDto> {
  const claim = await db.laundryClaim.findFirst({ where: { id, customerId }, include: parts })
  if (!claim) throw ApiError.notFound('Case')
  if (!canReview(claim)) throw refuse('This case cannot be looked at again here. Please contact support.', 'CANNOT_REVIEW')
  const next = await openClaim({ orderId: claim.orderId, customerId, problem: claim.problem as ClaimDto['problem'], itemIds: claim.itemIds, details: reason, photos, reviewOfId: id }).catch((error: unknown) => {
    // Two taps at once: the first one opened it.
    if ((error as { code?: string }).code === 'P2002') throw refuse('We already look at this case again.', 'CANNOT_REVIEW')
    throw error
  })
  tellShop(claim.order.shopId, claim.orderId, 'A second look is asked', `Order ${claim.order.number}, case ${next.number}.`)
  return claimDto(next, claim.order.number)
}

export async function listFor(where: Prisma.LaundryClaimWhereInput): Promise<ClaimDto[]> {
  return (await db.laundryClaim.findMany({ where, include: parts, orderBy: { createdAt: 'desc' }, take: 200 })).map((row) => claimDto(row, row.order.number))
}
export async function answerByShop(shopId: string, id: string, shopAnswer: string) {
  const { count } = await db.laundryClaim.updateMany({ where: { id, order: { shopId }, status: { in: ['open', 'checking'] } }, data: { shopAnswer, status: 'checking' } })
  if (!count) throw refuse('This case is decided already.')
  return listFor({ order: { shopId } })
}

/* ---------- Our team ---------- */

const adminDto = (row: Prisma.LaundryClaimGetPayload<{ include: typeof parts }>, people: Awaited<ReturnType<typeof peopleOf>>, staffId: string): AdminClaim => ({
  ...claimDto(row, row.order.number), customer: personOf(row.order, people), shopName: row.order.shop.name, paidBy: row.paidBy as 'shop', snapshot: row.snapshot, isMine: row.ownerId === staffId,
  earlier: row.reviewOf && { number: row.reviewOf.number, decision: row.reviewOf.decision, note: row.reviewOf.decisionNote, refundPaise: row.reviewOf.refundPaise },
  isLate: ['open', 'checking'].includes(row.status) && row.nextUpdateAt.getTime() < Date.now(), paidPaise: keptOf(row.order),
})
export async function adminList(staffId: string, isOpen: boolean) {
  const rows = await db.laundryClaim.findMany({ where: { status: { in: isOpen ? ['open', 'checking'] : ['decided', 'closed'] } }, include: parts, orderBy: isOpen ? { nextUpdateAt: 'asc' } : { decidedAt: 'desc' }, take: 300 })
  const people = await peopleOf(rows.map(({ order }) => order.order.customerId))
  return rows.map((row) => adminDto(row, people, staffId))
}
export async function take(staffId: string, id: string) {
  const { claimUpdateHours } = await getSettings()
  const { count } = await db.laundryClaim.updateMany({ where: { id, status: { in: ['open', 'checking'] } }, data: { ownerId: staffId, status: 'checking', nextUpdateAt: new Date(Date.now() + claimUpdateHours * HOUR) } })
  if (!count) throw refuse('This case is decided already.')
  await recordAudit(staffId, 'laundry.claim.take', 'laundry_claim', id)
  return adminList(staffId, true)
}

/** The decision, its money and a new order for the affected items are saved together. */
export async function decide(staffId: string, id: string, input: DecideClaim) {
  const claim = await db.laundryClaim.findUnique({ where: { id }, include: { order: { include: { order: true, items: true } } } })
  if (!claim) throw ApiError.notFound('Case')
  if (!['open', 'checking'].includes(claim.status)) throw refuse('This case is decided already.', 'CLAIM_DECIDED')
  const { order } = claim
  const isMoney = input.decision === 'refund' || input.decision === 'compensation'
  if (input.decision === 'refund') {
    const { _sum } = await db.laundryClaim.aggregate({ where: { orderId: claim.orderId, decision: 'refund' }, _sum: { refundPaise: true } })
    const left = keptOf(order) - (_sum.refundPaise ?? 0)
    if (input.refundPaise > left) throw ApiError.validation({ refundPaise: `The customer paid Rs ${(left / 100).toFixed(2)}. Choose compensation for more.` })
  }
  if (input.decision === 'rewash') await rewash(claim.id)
  await db.$transaction(async (tx) => {
    const { count } = await tx.laundryClaim.updateMany({
      where: { id, status: { in: ['open', 'checking'] } },
      data: { decision: input.decision, decisionNote: input.note, refundPaise: isMoney ? input.refundPaise : 0, paidBy: input.paidBy, status: input.decision === 'rewash' || input.decision === 'return' ? 'decided' : 'closed', decidedBy: staffId, decidedAt: new Date(), ownerId: staffId },
    })
    if (!count) throw refuse('Someone else just decided this case.', 'CLAIM_DECIDED')
    // The first payment stays as it was. This is a new entry that names the case.
    if (isMoney && !order.guestPhone) await postEntry(tx, { accountId: claim.customerId, amountPaise: input.refundPaise, kind: 'refund', reference: `laundry:claim:${id}`, note: `Case ${claim.number}` })
  })
  await recordAudit(staffId, 'laundry.claim.decide', 'laundry_claim', id, input)
  tellCustomer(claim.orderId, `Case ${claim.number} is decided`, input.note)
  tellShop(order.shopId, claim.orderId, `Case ${claim.number} is decided`, input.note)
  return adminList(staffId, true)
}
export async function close(staffId: string, id: string) {
  const { count } = await db.laundryClaim.updateMany({ where: { id, status: 'decided' }, data: { status: 'closed' } })
  if (!count) throw refuse('This case cannot be closed now.')
  await recordAudit(staffId, 'laundry.claim.close', 'laundry_claim', id)
  return adminList(staffId, false)
}

/** A new order for the affected items only: no charge, no plan and no commission, with both journeys. */
async function rewash(claimId: string) {
  const claim = await db.laundryClaim.findUniqueOrThrow({ where: { id: claimId }, include: { order: { include: { order: true, items: true } } } })
  const { order } = claim
  const items = order.items.filter((item) => item.isAccepted && (!claim.itemIds.length || claim.itemIds.includes(item.id)))
  if (!items.length) throw refuse('None of these items was worked on.')
  const shop = await db.laundryShop.findUniqueOrThrow({ where: { id: order.shopId }, include: withShop })
  const start = firstWindow(timesOf(shop), Date.now() + 2 * HOUR)
  const due = start && firstWindow(timesOf(shop), windowStart(start.day, start.hour) + WINDOW + 48 * HOUR)
  if (!start || !due) throw refuse('The shop is closed for the next weeks. Choose a refund.')
  const startAt = new Date(windowStart(start.day, start.hour))
  const dueAt = new Date(windowStart(due.day, due.hour))
  const { id: newId } = await createOrder({
    module: MODULE, flow: laundryFlow, customerId: order.order.customerId, totalPaise: 0, idempotencyKey: `rewash:${claimId}`,
    alsoSave: async (tx, { id: orderId }) => {
      const address = order.pickupAddress ?? order.returnAddress
      await tx.laundryOrder.create({
        data: {
          orderId, number: newNumber('LND'), shopId: order.shopId, origin: order.origin, kind: order.kind, pickupBy: order.pickupBy, returnBy: order.returnBy, guestName: order.guestName, guestPhone: order.guestPhone,
          ...(address ? { pickupAddress: address } : {}), ...(order.returnAddress ? { returnAddress: order.returnAddress } : {}), startAt, dueAt, firstDueAt: dueAt, isFirm: true, bags: 1, grams: 0, preferences: order.preferences,
          note: `Again, free of charge. Case ${claim.number}: ${claim.details}`.slice(0, 500), servicePaise: 0, estimatePaise: 0, startCode: order.startCode, rewashOfId: order.orderId,
          items: { create: items.map((item) => ({ service: item.service, name: item.name, unit: item.unit === 'quote' ? 'piece' : item.unit, pricePaise: 0, declared: item.accepted ?? item.declared, linePaise: 0, tag: item.tag, color: item.color, material: item.material, dueAt })) },
        },
      })
    },
  })
  tellAccount(order.order.customerId, newId, 'We do it again, free of charge', 'The shop collects the items. See the new order.')
  tellShop(order.shopId, newId, 'Free repeat order', `For case ${claim.number}. Please accept it.`)
}

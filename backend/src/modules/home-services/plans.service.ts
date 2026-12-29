import { hsItemSchema, type HsItem, type HsMyPlan, type HsPlan, type HsPlanInput, type HsVoucherInput } from '@contracts/home-services'
import { recordAudit } from '@/core/audit/audit'
import { balanceOf, lockWallet, postEntry } from '@/core/payments/wallet'
import { db } from '@/config/database'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { unique } from './catalog.service'
import { planUsesLeft } from './home-services.rules'

const DAY = 86_400_000
type Client = Prisma.TransactionClient
const cancelled = ['cancelled_by_customer', 'cancelled_by_admin']

const namesOf = async (ids: string[]) =>
  new Map((await db.homeServiceItem.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((s) => [s.id, s.name]))

/* ---------- Plans ---------- */

export async function plans(onlyShown = false): Promise<HsPlan[]> {
  const [rows, bought] = await Promise.all([
    db.homeServicePlan.findMany({ where: onlyShown ? { isActive: true } : {}, orderBy: [{ sortOrder: 'asc' }, { pricePaise: 'asc' }] }),
    onlyShown ? [] : db.homeServicePlanPurchase.groupBy({ by: ['planId'], _count: true }),
  ])
  const names = await namesOf(rows.flatMap((r) => r.freeServiceIds))
  return rows.map((row) => ({
    ...row,
    buyers: bought.find((b) => b.planId === row.id)?._count ?? 0,
    services: row.freeServiceIds.flatMap((id) => names.get(id) ?? []),
  }))
}

export async function savePlan(staffId: string, input: HsPlanInput, id?: string) {
  const row = await unique('name', 'There is already a plan with this name.', () =>
    id ? db.homeServicePlan.update({ where: { id }, data: input }) : db.homeServicePlan.create({ data: input })
  )
  await recordAudit(staffId, 'home-services.plan.save', 'home_service_plans', row.id, { pricePaise: input.pricePaise })
  return { id: row.id }
}

export async function planBuyers() {
  const rows = await db.homeServicePlanPurchase.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })
  const accounts = await db.account.findMany({ where: { id: { in: rows.map((r) => r.accountId) } }, select: { id: true, name: true, phone: true } })
  return rows.map((r) => {
    const who = accounts.find((a) => a.id === r.accountId)
    return { id: r.id, customer: who?.name ?? '', phone: who?.phone ?? '', name: r.name, paidPaise: r.paidPaise, createdAt: r.createdAt.toISOString(), endsAt: r.endsAt.toISOString() }
  })
}

/** The running plan of a customer, with how often each free service can still be booked. */
export async function runningPlan(accountId: string, client: Client = db) {
  const plan = await client.homeServicePlanPurchase.findFirst({ where: { accountId, endsAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
  if (!plan) return null
  const booked = await client.homeServiceBooking.findMany({ where: { planPurchaseId: plan.id, order: { status: { notIn: cancelled } } }, select: { items: true } })
  const items = booked.flatMap((b) => hsItemSchema.array().parse(b.items))
  return { ...plan, left: planUsesLeft(plan, items) }
}

export async function myPlan(accountId: string): Promise<HsMyPlan> {
  const plan = await runningPlan(accountId)
  if (!plan) return null
  const names = await namesOf(plan.freeServiceIds)
  return {
    id: plan.id,
    name: plan.name,
    endsAt: plan.endsAt.toISOString(),
    freeVisits: plan.freeVisits,
    services: plan.freeServiceIds.map((id) => ({ id, name: names.get(id) ?? '', left: plan.left.get(id) ?? 0 })),
  }
}

/** Paid from the Infinity balance. The customer adds money there first. */
export async function buyPlan(accountId: string, planId: string) {
  const plan = await db.homeServicePlan.findFirst({ where: { id: planId, isActive: true } })
  if (!plan) throw ApiError.notFound('Plan')
  await db.$transaction(async (tx) => {
    // One at a time: a second tap finds the plan that the first one bought.
    await lockWallet(tx, accountId)
    if (await runningPlan(accountId, tx)) throw ApiError.conflict('You already have a plan. You can buy another one when it ends.', 'HAS_PLAN')
    if ((await balanceOf(accountId, tx)) < plan.pricePaise) throw ApiError.conflict('Your balance is too low. Add money to your wallet first.', 'BALANCE_TOO_LOW')
    const row = await tx.homeServicePlanPurchase.create({
      data: {
        accountId, planId, name: plan.name, paidPaise: plan.pricePaise, freeServiceIds: plan.freeServiceIds, usesEach: plan.usesEach, freeVisits: plan.freeVisits,
        endsAt: new Date(Date.now() + plan.days * DAY),
      },
    })
    await postEntry(tx, { accountId, amountPaise: -plan.pricePaise, kind: 'home-services.plan', reference: `home-services:plan:${row.id}` })
  })
  return myPlan(accountId)
}

/** Two bookings at the same moment must not use the same free visit. Call it with the wallet locked. */
export async function checkPlan(tx: Client, accountId: string, purchaseId: string, items: HsItem[]) {
  const plan = await runningPlan(accountId, tx)
  const wanted = new Map<string, number>()
  for (const i of items) wanted.set(i.serviceId, (wanted.get(i.serviceId) ?? 0) + i.planQuantity)
  if (plan?.id !== purchaseId || [...wanted].some(([id, n]) => n > (plan.left.get(id) ?? 0))) {
    throw ApiError.conflict('Your plan has changed. Please check the new total.', 'PRICE_CHANGED')
  }
}

/* ---------- Vouchers ---------- */

export async function vouchers() {
  const rows = await db.homeServiceVoucher.findMany({ orderBy: { createdAt: 'desc' }, omit: { createdAt: true } })
  return rows.map((r) => ({ ...r, expiresAt: r.expiresAt?.toISOString() ?? null }))
}

export async function saveVoucher(staffId: string, input: HsVoucherInput, id?: string) {
  const data = { ...input, expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
  const row = await unique('code', 'There is already a voucher with this code.', () =>
    id ? db.homeServiceVoucher.update({ where: { id }, data }) : db.homeServiceVoucher.create({ data })
  )
  await recordAudit(staffId, 'home-services.voucher.save', 'home_service_vouchers', row.id, { amountPaise: input.amountPaise, uses: input.uses })
  return { id: row.id }
}

export async function redeem(accountId: string, code: string) {
  const no = (why: string) => ApiError.validation({ code: why })
  const voucher = await db.homeServiceVoucher.findUnique({ where: { code } })
  if (!voucher?.isActive || (voucher.expiresAt && voucher.expiresAt <= new Date())) throw no('This voucher is not valid.')
  const reference = `home-services:voucher:${voucher.id}:${accountId}`
  await db.$transaction(async (tx) => {
    await lockWallet(tx, accountId)
    if (await tx.walletEntry.findUnique({ where: { reference } })) throw no('You have already used this voucher.')
    const { count } = await tx.homeServiceVoucher.updateMany({ where: { id: voucher.id, isActive: true, used: { lt: voucher.uses } }, data: { used: { increment: 1 } } })
    if (!count) throw no('This voucher has been used up.')
    await postEntry(tx, { accountId, amountPaise: voucher.amountPaise, kind: 'home-services.voucher', reference })
  })
  return { amountPaise: voucher.amountPaise }
}

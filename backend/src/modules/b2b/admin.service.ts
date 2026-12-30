import {
  b2bLineSchema,
  b2bOrderStates,
  type B2bAdminBuyer,
  type B2bAdminProduct,
  type B2bAdminSupplier,
  type B2bAdminWithdrawal,
  type B2bDashboard,
  type B2bDecision,
  type B2bSupplierRules,
} from '@contracts/b2b'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { pushNotice } from '@/core/notifications/push'
import { postEntry } from '@/core/payments/wallet'
import { ApiError } from '@/utils/ApiError'
import { DAY_MS, dayInIndia, dueOf, shownState } from './b2b.rules'
import { toBuyer } from './buyers.service'
import { productInclude, supplierInclude, toOwnProduct, toSupplierCard, unique } from './catalog.service'
import { readPayTo } from './suppliers.service'

const decided = ({ approve, reason }: B2bDecision) => ({ status: approve ? 'approved' : 'rejected', rejectionReason: approve ? '' : reason })

/* ---------- Buyers ---------- */

export async function buyers(): Promise<B2bAdminBuyer[]> {
  const rows = await db.b2bBuyer.findMany({ orderBy: { createdAt: 'desc' }, take: 1000, include: { _count: { select: { orders: true } } } })
  return rows.map((row) => ({ ...toBuyer(row), accountId: row.accountId, phone: row.phone, createdAt: row.createdAt.toISOString(), orders: row._count.orders }))
}

export async function decideBuyer(staffId: string, accountId: string, decision: B2bDecision) {
  const { count } = await db.b2bBuyer.updateMany({ where: { accountId }, data: decided(decision) })
  if (!count) throw ApiError.notFound('Buyer')
  await recordAudit(staffId, 'b2b.buyer.decide', 'b2b_buyers', accountId, decision)
  void pushNotice([accountId], {
    key: accountId,
    title: 'B2B Procurement',
    body: decision.approve ? 'Your business is approved. You can order now.' : `Your business was not approved: ${decision.reason}`,
  })
}

/* ---------- Suppliers ---------- */

/** The statuses of purchases that count as sold to a supplier. */
const supplied = ['accepted', 'packed', 'dispatched', 'arrived', 'problem', 'delivered']

export async function suppliers(): Promise<B2bAdminSupplier[]> {
  const include = supplierInclude()
  const money = { goodsPaise: true, discountPaise: true, gstPaise: true } as const
  const [rows, bought, sold] = await Promise.all([
    db.b2bSupplier.findMany({ orderBy: { createdAt: 'desc' }, take: 1000, include: { ...include, _count: { select: { ...include._count.select, orders: true } } } }),
    db.b2bPurchase.groupBy({ by: ['supplierId'], where: { order: { status: { in: supplied } } }, _sum: money }),
    db.b2bOrder.groupBy({ by: ['supplierId'], where: { paidAt: { not: null }, order: { status: { not: 'cancelled' } } }, _sum: { ...money, freightPaise: true } }),
  ])
  const sumOf = (list: { supplierId: string; _sum: Partial<Record<'goodsPaise' | 'discountPaise' | 'gstPaise' | 'freightPaise', number | null>> }[], id: string) => {
    const sum = list.find(({ supplierId }) => supplierId === id)?._sum
    return (sum?.goodsPaise ?? 0) - (sum?.discountPaise ?? 0) + (sum?.gstPaise ?? 0) + (sum?.freightPaise ?? 0)
  }
  return rows.map((row) => ({
    ...toSupplierCard(row),
    isActive: row.isActive,
    phone: row.phone,
    gstin: row.gstin,
    isComplete: row.city !== '' && row.gstin !== '',
    orders: row._count.orders,
    boughtPaise: sumOf(bought, row.id),
    soldPaise: sumOf(sold, row.id),
    createdAt: row.createdAt.toISOString(),
  }))
}

export async function saveSupplier(staffId: string, id: string, rules: B2bSupplierRules) {
  await unique(() => db.b2bSupplier.update({ where: { id }, data: rules }))
  await recordAudit(staffId, 'b2b.supplier.save', 'b2b_suppliers', id, rules)
}

/* ---------- Products ---------- */

export async function products(): Promise<B2bAdminProduct[]> {
  const rows = await db.b2bProduct.findMany({ include: productInclude(), orderBy: { updatedAt: 'desc' }, take: 1000 })
  return rows.map((row) => ({ ...toOwnProduct(row), createdAt: row.createdAt.toISOString() }))
}

export async function saveProduct(staffId: string, id: string, data: { isFeatured: boolean }) {
  await unique(() => db.b2bProduct.update({ where: { id }, data }))
  await recordAudit(staffId, 'b2b.product.save', 'b2b_products', id, data)
}

/* ---------- Withdrawals ---------- */

export async function withdrawals(staffId: string): Promise<B2bAdminWithdrawal[]> {
  const rows = await db.b2bWithdrawal.findMany({ orderBy: { createdAt: 'desc' }, take: 300, include: { supplier: true } })
  // Bank details are private, so every look is recorded.
  if (rows.length) await recordAudit(staffId, 'b2b.withdrawals.view', 'b2b_withdrawals')
  return rows.map(({ id, supplier, amountPaise, payTo, status, note, createdAt }) => ({
    id,
    supplierName: supplier.name,
    phone: supplier.phone,
    amountPaise,
    payTo: status === 'asked' ? readPayTo(payTo) : '',
    status: status as B2bAdminWithdrawal['status'],
    note,
    createdAt: createdAt.toISOString(),
  }))
}

export async function answerWithdrawal(staffId: string, id: string, { paid, note }: { paid: boolean; note: string }) {
  await db.$transaction(async (tx) => {
    const { count } = await tx.b2bWithdrawal.updateMany({ where: { id, status: 'asked' }, data: { status: paid ? 'paid' : 'refused', note, answeredAt: new Date() } })
    if (!count) throw ApiError.conflict('This request was already answered.', 'ANSWERED')
    if (paid) return
    const { supplier, amountPaise } = await tx.b2bWithdrawal.findUniqueOrThrow({ where: { id }, include: { supplier: true } })
    await postEntry(tx, { accountId: supplier.accountId, amountPaise, kind: 'b2b.withdrawal', reference: `b2b:withdrawal-back:${id}` })
  })
  await recordAudit(staffId, 'b2b.withdrawal.answer', 'b2b_withdrawals', id, { paid, note })
}

/* ---------- Dashboard ---------- */

function topOf<T extends { salesPaise: number }>(rows: Map<string, T>) {
  return [...rows.values()].sort((a, b) => b.salesPaise - a.salesPaise).slice(0, 10)
}

/** Sales are the paid orders of buyers that were not cancelled, with GST and freight. */
export async function dashboard(days: number): Promise<B2bDashboard> {
  const since = new Date(Date.now() - days * DAY_MS)
  const [rows, purchases, openRfqs, waitingBuyers, orderTransfers, purchaseTransfers, asked, problems] = await Promise.all([
    db.b2bOrder.findMany({ where: { order: { createdAt: { gte: since } } }, include: { order: true, supplier: { select: { name: true } } } }),
    db.b2bPurchase.findMany({ select: { advancePaise: true, paidPaise: true, order: { select: { status: true, totalPaise: true, createdAt: true } } } }),
    db.b2bRfq.count({ where: { status: 'open' } }),
    db.b2bBuyer.count({ where: { status: 'pending' } }),
    db.b2bOrder.count({ where: { transferStatus: 'submitted', paidAt: null, order: { status: 'accepted' } } }),
    db.b2bPurchase.count({ where: { transferStatus: 'submitted' } }),
    db.b2bWithdrawal.count({ where: { status: 'asked' } }),
    db.order.count({ where: { module: 'b2b', status: 'problem' } }),
  ])
  const byDay = new Map<string, B2bDashboard['byDay'][number]>()
  for (let i = days - 1; i >= 0; i--) {
    const day = dayInIndia(new Date(Date.now() - i * DAY_MS))
    byDay.set(day, { day, orders: 0, salesPaise: 0 })
  }
  const topSuppliers = new Map<string, B2bDashboard['topSuppliers'][number]>()
  const topProducts = new Map<string, B2bDashboard['topProducts'][number]>()
  const totals = { salesPaise: 0, suppliedPaise: 0, supplierDuePaise: 0 }
  for (const { order, ...money } of purchases) {
    const totalPaise = Number(order.totalPaise)
    if (supplied.includes(order.status) && order.createdAt >= since) totals.suppliedPaise += totalPaise
    totals.supplierDuePaise += dueOf(order.status, { ...money, totalPaise })
  }
  const counts = new Map<string, number>()
  for (const row of rows) {
    const state = shownState(row.order.status, row.paidAt)
    counts.set(state, (counts.get(state) ?? 0) + 1)
    const isSale = row.paidAt !== null && state !== 'cancelled'
    const salesPaise = isSale ? Number(row.order.totalPaise) : 0
    const day = byDay.get(dayInIndia(row.order.createdAt))
    if (day) {
      day.orders += 1
      day.salesPaise += salesPaise
    }
    if (!isSale) continue
    totals.salesPaise += salesPaise
    const supplier = topSuppliers.get(row.supplierId) ?? { id: row.supplierId, name: row.supplier.name, orders: 0, salesPaise: 0 }
    topSuppliers.set(row.supplierId, { ...supplier, orders: supplier.orders + 1, salesPaise: supplier.salesPaise + salesPaise })
    for (const line of b2bLineSchema.array().parse(row.lines)) {
      const key = line.productId ?? line.name
      const product = topProducts.get(key) ?? { name: line.name, quantity: 0, salesPaise: 0 }
      topProducts.set(key, { ...product, quantity: product.quantity + line.quantity, salesPaise: product.salesPaise + line.amountPaise })
    }
  }
  return {
    days,
    orders: rows.length,
    ...totals,
    openRfqs,
    waiting: { purchases: purchases.filter(({ order }) => order.status === 'placed').length, problems, buyers: waitingBuyers, transfers: orderTransfers + purchaseTransfers, withdrawals: asked },
    byStatus: b2bOrderStates.map((status) => ({ status, count: counts.get(status) ?? 0 })),
    byDay: [...byDay.values()],
    topSuppliers: topOf(topSuppliers),
    topProducts: topOf(topProducts),
  }
}

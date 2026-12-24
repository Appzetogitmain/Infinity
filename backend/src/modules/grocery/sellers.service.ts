import { signUpDocumentsSchema, defaultDocuments, type SellerReviewDto, type SignUpDocument } from '@contracts/grocery/sellers'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { ApiError } from '@/utils/ApiError'
import { getSeller, refuse } from './stores.service'

/** What the admin decides about sellers. The list and the form of a store are in stores.service.ts. */

/* ---------- Approval ---------- */

/** Customers see the store from now on. The seller switches its orders on in the Vendor app. */
export async function approve(id: string, staffId: string) {
  const { count } = await db.groceryStore.updateMany({
    where: { id, approvalStatus: { in: ['pending', 'rejected'] } },
    data: { approvalStatus: 'approved', rejectionReason: '', isActive: true },
  })
  const seller = await getSeller(id)
  if (!count) throw ApiError.conflict('This seller is already approved.', 'ALREADY_ANSWERED')
  await recordAudit(staffId, 'grocery.store.approve', 'grocery_store', id)
  return seller
}

/** For a new seller and for one that was approved before. Customers no longer see the store. Orders it already has go on. */
export async function reject(id: string, staffId: string, reason: string) {
  const { count } = await db.groceryStore.updateMany({
    where: { id, approvalStatus: { in: ['pending', 'approved'] } },
    data: { approvalStatus: 'rejected', rejectionReason: reason, isActive: false, isAcceptingOrders: false },
  })
  const seller = await getSeller(id)
  if (!count) throw ApiError.conflict('This seller is already rejected.', 'ALREADY_ANSWERED')
  await recordAudit(staffId, 'grocery.store.reject', 'grocery_store', id, { reason })
  return seller
}

/* ---------- Changes in a row ---------- */

export async function setAccepting(id: string, staffId: string, isAcceptingOrders: boolean) {
  const { count } = await db.groceryStore.updateMany({
    where: { id, ...(isAcceptingOrders ? { approvalStatus: 'approved' } : {}) },
    data: { isAcceptingOrders },
  })
  if (!count) await refuse(id)
  await recordAudit(staffId, 'grocery.store.accepting', 'grocery_store', id, { isAcceptingOrders })
  return getSeller(id)
}

/** The new rate is for new orders. Each order keeps the commission it was placed with. */
export async function setCommission(id: string, staffId: string, commissionBps: number) {
  const { commissionBps: before } = await getSeller(id)
  await db.groceryStore.update({ where: { id }, data: { commissionBps } })
  await recordAudit(staffId, 'grocery.store.commission', 'grocery_store', id, { before, after: commissionBps })
  return getSeller(id)
}

/** Only a store without orders: orders, reviews and reports need the store they belong to. */
export async function remove(id: string, staffId: string) {
  const seller = await getSeller(id)
  await db.$transaction(async (tx) => {
    // Locked, so no order is placed in between.
    await tx.$executeRaw`SELECT id FROM grocery_stores WHERE id = ${id}::uuid FOR UPDATE`
    if (await tx.groceryOrder.count({ where: { storeId: id } })) {
      throw ApiError.conflict('This seller has orders, so it cannot be deleted. Ban it to hide it from customers.', 'HAS_ORDERS')
    }
    const products = await tx.groceryProduct.findMany({ where: { storeId: id }, select: { id: true } })
    await tx.groceryFavorite.deleteMany({ where: { targetId: { in: [id, ...products.map((product) => product.id)] } } })
    await tx.groceryProduct.deleteMany({ where: { storeId: id } })
    await tx.groceryStore.delete({ where: { id } })
  })
  await recordAudit(staffId, 'grocery.store.delete', 'grocery_store', id, { name: seller.name, products: seller.productCount })
  return { id }
}

/* ---------- Reviews ---------- */

export async function reviews(): Promise<{ rows: SellerReviewDto[]; total: number }> {
  const [rows, total] = await Promise.all([
    db.groceryReview.findMany({
      include: { store: { select: { name: true } }, order: { select: { number: true } } },
      orderBy: { createdAt: 'desc' },
      take: 1000,
    }),
    db.groceryReview.count(),
  ])
  return {
    rows: rows.map(({ id, store, order, customerName, comment, rating, createdAt }) => ({
      id,
      orderNumber: order.number,
      storeName: store.name,
      customerName,
      comment,
      rating,
      createdAt: createdAt.toISOString(),
    })),
    total,
  }
}

/* ---------- Sign-up documents ---------- */

const key = 'sign_up_documents'

export async function documents(): Promise<SignUpDocument[]> {
  const row = await db.grocerySetting.findUnique({ where: { key } })
  return row ? signUpDocumentsSchema.parse(row.value) : defaultDocuments
}

export async function saveDocuments(value: SignUpDocument[], staffId: string) {
  await db.grocerySetting.upsert({
    where: { key },
    create: { key, value, updatedBy: staffId },
    update: { value, updatedBy: staffId },
  })
  await recordAudit(staffId, 'grocery.sign_up_documents.update', 'grocery_settings', key, value)
  return value
}

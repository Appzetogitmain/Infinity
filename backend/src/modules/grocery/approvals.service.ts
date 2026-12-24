import type { z } from 'zod'
import type { approveAllSchema, ProductRequestDto } from '@contracts/grocery/products'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { lockProduct, toProductDto, withPacks, writePacks } from './catalog.service'
import { describeEdit, editOf, withEdit } from './product-approval'

/** What sellers sent for approval: new products, and changes to products that are on sale. */

const LIMIT = 500

const waiting = {
  OR: [
    { approvalStatus: 'pending' },
    { approvalStatus: 'approved', pendingEdit: { path: ['status'], equals: 'pending' } },
  ],
} satisfies Prisma.GroceryProductWhereInput

export async function requests() {
  const [rows, total, categories] = await Promise.all([
    db.groceryProduct.findMany({
      where: waiting,
      include: { ...withPacks, store: { select: { name: true } } },
      orderBy: [{ requestedAt: 'asc' }, { id: 'asc' }],
      take: LIMIT,
    }),
    db.groceryProduct.count({ where: waiting }),
    db.groceryCategory.findMany({ select: { id: true, name: true } }),
  ])
  const names = new Map(categories.map(({ id, name }) => [id, name]))
  const categoryName = (id: string) => names.get(id) ?? 'Removed category'
  const toRequest = (row: (typeof rows)[number]): ProductRequestDto => {
    const live = toProductDto(row)
    const edit = row.approvalStatus === 'approved' ? editOf(row.pendingEdit) : null
    const product = withEdit(live, edit)
    return {
      product,
      storeName: row.store.name,
      categoryName: categoryName(product.categoryId),
      requestedAt: (row.requestedAt ?? row.createdAt).toISOString(),
      edits: edit ? describeEdit(live, edit.changes, categoryName) : [],
    }
  }
  return { rows: rows.map(toRequest), total }
}

/** The product, locked, with what waits. Someone else may have answered in the meantime. */
async function claim(tx: Prisma.TransactionClient, id: string, requestedAt?: string) {
  await lockProduct(tx, id)
  const row = await tx.groceryProduct.findUnique({ where: { id } })
  if (!row) throw ApiError.notFound('Product')
  const stored = editOf(row.pendingEdit)
  const edit = row.approvalStatus === 'approved' && stored?.status === 'pending' ? stored : null
  if (row.approvalStatus !== 'pending' && !edit) throw ApiError.conflict('This request was already answered.', 'ALREADY_ANSWERED')
  if (requestedAt && requestedAt !== (row.requestedAt ?? row.createdAt).toISOString()) {
    throw ApiError.conflict('The seller changed this request since you opened it. Load the page again and look at it.', 'REQUEST_CHANGED')
  }
  return { row, edit }
}

export async function approve(id: string, staffId: string, requestedAt: string) {
  const edit = await db.$transaction(async (tx) => {
    const { row, edit } = await claim(tx, id, requestedAt)
    if (!edit) {
      await tx.groceryProduct.update({ where: { id }, data: { approvalStatus: 'approved', rejectionReason: '' } })
      return null
    }
    const { packs, ...fields } = edit.changes
    if (fields.categoryId && !(await tx.groceryCategory.count({ where: { id: fields.categoryId } }))) {
      throw ApiError.conflict('The category this seller chose was removed. Reject the change so they can choose another.', 'CATEGORY_GONE')
    }
    await tx.groceryProduct.update({ where: { id }, data: { ...fields, pendingEdit: Prisma.DbNull } })
    if (packs) {
      const live = new Set((await tx.groceryPack.findMany({ where: { productId: id }, select: { id: true } })).map((pack) => pack.id))
      // A pack that is on sale keeps its count: units were sold since the change was sent.
      const next = packs.map(({ stock, ...pack }) => (live.has(pack.id) ? pack : { ...pack, stock }))
      await writePacks(tx, id, next, { reason: 'seller', actorId: row.storeId })
    }
    return edit
  })
  await recordAudit(staffId, 'grocery.product.approve', 'grocery_product', id, edit ? { changes: edit.changes } : {})
  return { id }
}

export async function reject(id: string, staffId: string, reason: string) {
  await db.$transaction(async (tx) => {
    const { edit } = await claim(tx, id)
    await tx.groceryProduct.update({
      where: { id },
      data: edit ? { pendingEdit: { ...edit, status: 'rejected', rejectionReason: reason } } : { approvalStatus: 'rejected', rejectionReason: reason },
    })
  })
  await recordAudit(staffId, 'grocery.product.reject', 'grocery_product', id, { reason })
  return { id }
}

/** Each product by itself, so one that cannot be approved stays in the list and does not stop the others. */
export async function approveAll({ storeId, until }: z.infer<typeof approveAllSchema>, staffId: string) {
  const rows = await db.groceryProduct.findMany({
    where: { AND: [waiting, { storeId, requestedAt: { lte: new Date(until) } }] },
    select: { id: true, requestedAt: true },
    orderBy: [{ requestedAt: 'asc' }, { id: 'asc' }],
    take: LIMIT,
  })
  let approved = 0
  for (const { id, requestedAt } of rows) {
    try {
      await approve(id, staffId, requestedAt!.toISOString())
      approved++
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
    }
  }
  return { approved }
}

import type { z } from 'zod'
import type { ApplyPrices, priceHistorySchema, PricePreview, PriceRunDto, PriceScope } from '@contracts/grocery/price-runs'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { GroceryPriceRun, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { adjusted, revertible, standingOf, type RunLine } from './price-runs'

/**
 * Raises or cuts the prices of many products at once. A run writes the new prices into the packs, so the shelf, the cart
 * and the order all read the same price. It is one transaction: all of it happens, or nothing.
 */

type Tx = Prisma.TransactionClient
/** Thousands of prices can take longer than the usual 5 seconds. */
const slow = { maxWait: 10_000, timeout: 60_000 }
const SAMPLES = 5
const HISTORY = 30

/** Products that are not approved yet, and those of stores that are not approved, are left alone. */
const covered = ({ storeId, city, categoryId }: PriceScope): Prisma.GroceryProductWhereInput => ({
  approvalStatus: 'approved',
  storeId,
  store: { approvalStatus: 'approved', ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}) },
  ...(categoryId ? { OR: [{ categoryId }, { category: { parentId: categoryId } }] } : {}),
})

async function namesOf(tx: Tx, { storeId, categoryId }: PriceScope) {
  const store = storeId ? await tx.groceryStore.findUnique({ where: { id: storeId }, select: { name: true } }) : null
  const category = categoryId ? await tx.groceryCategory.findUnique({ where: { id: categoryId }, select: { name: true } }) : null
  if (storeId && !store) throw ApiError.validation({ storeId: 'Choose a seller.' })
  if (categoryId && !category) throw ApiError.validation({ categoryId: 'Choose a category.' })
  return { storeName: store?.name ?? '', categoryName: category?.name ?? '' }
}

/** What a run would write for each product it covers. */
async function plan(tx: Tx, scope: PriceScope) {
  const products = await tx.groceryProduct.findMany({
    where: covered(scope),
    select: {
      id: true,
      name: true,
      priceAdjustBps: true,
      store: { select: { name: true } },
      packs: { select: { id: true, pricePaise: true, mrpPaise: true }, orderBy: { sortOrder: 'asc' } },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
  const changes = products.flatMap((product) => {
    const next = adjusted(product, scope.percentBps)
    return next ? [{ product, next }] : []
  })
  return { changes, skipped: products.length - changes.length }
}

export async function preview(scope: PriceScope): Promise<PricePreview> {
  await namesOf(db, scope)
  const { changes, skipped } = await plan(db, scope)
  return {
    products: changes.length,
    packs: changes.reduce((sum, { next }) => sum + next.packs.length, 0),
    skipped,
    samples: changes.slice(0, SAMPLES).map(({ product, next }) => ({
      name: product.name,
      storeName: product.store.name,
      packs: next.packs.length,
      pricePaise: product.packs[0]!.pricePaise,
      nextPaise: next.packs[0]!.pricePaise,
    })),
  }
}

/**
 * One run at a time: two at once would each keep the half-changed prices of the other as "before".
 * A run gets its time after this, so the newest one is really the last.
 */
const takeTurn = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('grocery_price_run'))`

const CHUNK = 1000
const chunks = <T>(rows: T[]) => Array.from({ length: Math.ceil(rows.length / CHUNK) }, (_, i) => rows.slice(i * CHUNK, (i + 1) * CHUNK))

/** Products first and then packs, the order a product's own form takes them in. Until the end nobody else changes them. */
async function lock(tx: Tx, productIds: string[]) {
  await tx.$executeRaw`SELECT id FROM grocery_products WHERE id = ANY(${productIds}::uuid[]) ORDER BY id FOR UPDATE`
  await tx.$executeRaw`SELECT id FROM grocery_packs WHERE product_id = ANY(${productIds}::uuid[]) ORDER BY id FOR UPDATE`
}

async function writePrices(tx: Tx, packs: { id: string; pricePaise: number; mrpPaise: number }[], products: { id: string; adjustBps: number }[]) {
  for (const part of chunks(packs)) {
    await tx.$executeRaw`
      UPDATE grocery_packs p SET price_paise = v.price, mrp_paise = v.mrp
      FROM unnest(${part.map((x) => x.id)}::uuid[], ${part.map((x) => x.pricePaise)}::int[], ${part.map((x) => x.mrpPaise)}::int[]) AS v(id, price, mrp)
      WHERE p.id = v.id`
  }
  for (const part of chunks(products)) {
    await tx.$executeRaw`
      UPDATE grocery_products p SET price_adjust_bps = v.bps, updated_at = now()
      FROM unnest(${part.map((x) => x.id)}::uuid[], ${part.map((x) => x.adjustBps)}::int[]) AS v(id, bps)
      WHERE p.id = v.id`
  }
}

export async function apply({ key, expectedProducts, ...scope }: ApplyPrices, staffId: string) {
  const { run, isNew } = await db.$transaction(async (tx) => {
    await takeTurn(tx)
    const earlier = await tx.groceryPriceRun.findUnique({ where: { key } })
    if (earlier) {
      const isSame =
        earlier.percentBps === scope.percentBps &&
        earlier.storeId === (scope.storeId ?? null) &&
        earlier.city === (scope.city ?? '') &&
        earlier.categoryId === (scope.categoryId ?? null)
      if (!isSame) throw ApiError.conflict('This key was already used for a different adjustment. Preview it again.', 'IDEMPOTENCY_MISMATCH')
      return { run: earlier, isNew: false }
    }
    const names = await namesOf(tx, scope)
    const ids = await tx.groceryProduct.findMany({ where: covered(scope), select: { id: true } })
    await lock(tx, ids.map(({ id }) => id))
    const { changes, skipped } = await plan(tx, scope)
    if (changes.length !== expectedProducts) {
      throw ApiError.conflict('The products changed since the preview. Preview it again.', 'PREVIEW_OUTDATED')
    }
    const lines = changes.flatMap(({ product, next }) =>
      next.packs.map((pack, i) => ({
        packId: pack.id,
        productId: product.id,
        pricePaise: product.packs[i]!.pricePaise,
        mrpPaise: product.packs[i]!.mrpPaise,
        adjustBps: product.priceAdjustBps,
        afterPricePaise: pack.pricePaise,
        afterMrpPaise: pack.mrpPaise,
      }))
    )
    const created = await tx.groceryPriceRun.create({
      data: { key, ...scope, ...names, productsChanged: changes.length, productsSkipped: skipped, staffId, createdAt: new Date() },
    })
    for (const part of chunks(lines)) await tx.groceryPriceRunItem.createMany({ data: part.map((line) => ({ ...line, runId: created.id })) })
    await writePrices(
      tx,
      changes.flatMap(({ next }) => next.packs),
      changes.map(({ product, next }) => ({ id: product.id, adjustBps: next.net }))
    )
    return { run: created, isNew: true }
  }, slow)
  if (isNew) await recordAudit(staffId, 'grocery.prices.adjust', 'grocery_price_run', run.id, { ...scope, products: run.productsChanged })
  return { changed: run.productsChanged, skipped: run.productsSkipped }
}

/** A newer run that is not undone and may cover the same products. That one has to be undone first. */
const isUnder = (run: GroceryPriceRun, newer: GroceryPriceRun) =>
  !newer.revertsId && !newer.revertedAt && newer.createdAt > run.createdAt && (!run.storeId || !newer.storeId || run.storeId === newer.storeId)

export async function revert(id: string, staffId: string) {
  const undo = await db.$transaction(async (tx) => {
    await takeTurn(tx)
    const run = await tx.groceryPriceRun.findUnique({ where: { id }, include: { items: true } })
    if (!run) throw ApiError.notFound('Price adjustment')
    if (run.revertsId) throw ApiError.conflict('An undo cannot be undone. Make a new adjustment.', 'NOT_REVERTIBLE')
    if (run.revertedAt) throw ApiError.conflict('This adjustment was already undone.', 'ALREADY_REVERTED')
    const later = await tx.groceryPriceRun.findMany({ where: { createdAt: { gt: run.createdAt } } })
    if (later.some((newer) => isUnder(run, newer))) {
      throw ApiError.conflict('A newer adjustment covers the same products. Undo that one first.', 'NEWER_RUN')
    }

    const productIds = [...new Set(run.items.map((item) => item.productId))]
    await lock(tx, productIds)
    const now = new Map<string, { pricePaise: number; mrpPaise: number }>()
    for (const part of chunks(run.items)) {
      const packs = await tx.groceryPack.findMany({ where: { id: { in: part.map((item) => item.packId) } } })
      for (const pack of packs) now.set(pack.id, pack)
    }
    const { back, kept } = revertible(run.items satisfies RunLine[], now)
    const before = new Map(back.map((line) => [line.productId, line.adjustBps]))
    await writePrices(
      tx,
      back.map(({ packId, pricePaise, mrpPaise }) => ({ id: packId, pricePaise, mrpPaise })),
      [...before].map(([productId, adjustBps]) => ({ id: productId, adjustBps }))
    )
    await tx.groceryPriceRun.update({ where: { id }, data: { revertedAt: new Date() } })
    const { storeId, storeName, city, categoryId, categoryName, percentBps } = run
    return tx.groceryPriceRun.create({
      data: {
        // One undo for each run, so its key is the run.
        key: run.id,
        revertsId: run.id,
        percentBps,
        ...{ storeId, storeName, city, categoryId, categoryName },
        productsChanged: before.size,
        productsSkipped: kept,
        staffId,
        createdAt: new Date(),
      },
    })
  }, slow)
  await recordAudit(staffId, 'grocery.prices.revert', 'grocery_price_run', id, { products: undo.productsChanged, kept: undo.productsSkipped })
  return { changed: undo.productsChanged, skipped: undo.productsSkipped }
}

export async function history(): Promise<z.infer<typeof priceHistorySchema>> {
  const [runs, groups] = await Promise.all([
    db.groceryPriceRun.findMany({ orderBy: { createdAt: 'desc' }, take: HISTORY }),
    db.groceryProduct.groupBy({ by: ['storeId', 'priceAdjustBps'], where: { approvalStatus: 'approved' }, _count: { _all: true } }),
  ])
  const byStore = new Map<string, { bps: number; products: number }[]>()
  for (const { storeId, priceAdjustBps, _count } of groups) {
    byStore.set(storeId, [...(byStore.get(storeId) ?? []), { bps: priceAdjustBps, products: _count._all }])
  }
  const [staff, stores] = await Promise.all([
    db.adminUser.findMany({ where: { id: { in: runs.map((run) => run.staffId) } }, select: { id: true, name: true } }),
    db.groceryStore.findMany({ where: { id: { in: [...byStore.keys()] } }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  ])
  const nameOf = new Map(staff.map(({ id, name }) => [id, name]))
  const toDto = (run: GroceryPriceRun): PriceRunDto => ({
    id: run.id,
    percentBps: run.percentBps,
    storeName: run.storeName,
    city: run.city,
    categoryName: run.categoryName,
    productsChanged: run.productsChanged,
    productsSkipped: run.productsSkipped,
    by: nameOf.get(run.staffId) ?? '',
    isUndo: run.revertsId !== null,
    isReverted: run.revertedAt !== null,
    // The rows are the newest ones, so every run newer than this one is among them.
    canRevert: !run.revertsId && !run.revertedAt && !runs.some((newer) => isUnder(run, newer)),
    createdAt: run.createdAt.toISOString(),
  })
  return {
    runs: runs.map(toDto),
    standing: stores.flatMap(({ id, name }) => {
      const standing = standingOf(byStore.get(id) ?? [])
      return standing ? [{ storeId: id, storeName: name, ...standing }] : []
    }),
  }
}

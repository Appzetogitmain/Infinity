import {
  adminBannerSchema,
  bannerSchema,
  cashbackSchema,
  couponSchema,
  offerSchema,
  type AdminBannerDto,
  type BannerDto,
  type BannerInput,
  type CampaignDto,
  type CampaignInput,
  type CashbackDto,
  type CashbackInput,
  type CouponDto,
  type CouponInput,
  type OfferDto,
} from '@contracts/grocery/marketing'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import type { GroceryCampaign, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { cancelledStates } from './grocery.flow'
import { dayInIndia, isRunning, judgeCashback, judgeCoupon } from './marketing'

/** Coupons, banners, campaigns and cashback offers. An admin makes them; customers get only those of today. */

const newest = { orderBy: { createdAt: 'desc' }, take: 500 } as const

/** Rows whose first and last day have today between them. An empty day is no limit. */
const onToday = (today: string) =>
  ({
    isActive: true,
    AND: [{ OR: [{ startDay: null }, { startDay: { lte: today } }] }, { OR: [{ endDay: null }, { endDay: { gte: today } }] }],
  }) satisfies Prisma.GroceryCouponWhereInput & Prisma.GroceryBannerWhereInput

/* ---------- Coupons ---------- */

export const coupons = async (): Promise<CouponDto[]> =>
  (await db.groceryCoupon.findMany(newest)).map((row) => couponSchema.parse(row))

export async function saveCoupon(id: string | null, staffId: string, input: CouponInput): Promise<CouponDto> {
  const [sameCode, store, known] = await Promise.all([
    db.groceryCoupon.findUnique({ where: { code: input.code } }),
    input.storeId ? db.groceryStore.count({ where: { id: input.storeId } }) : 1,
    id ? db.groceryCoupon.count({ where: { id } }) : 1,
  ])
  if (!known) throw ApiError.notFound('Coupon')
  if (sameCode && sameCode.id !== id) throw ApiError.validation({ code: 'This code is already used.' })
  if (!store) throw ApiError.validation({ storeId: 'Choose a store.' })
  const row = id ? await db.groceryCoupon.update({ where: { id }, data: input }) : await db.groceryCoupon.create({ data: input })
  await recordAudit(staffId, `grocery.coupon.${id ? 'update' : 'create'}`, 'grocery_coupon', row.id, input)
  return couponSchema.parse(row)
}

/** A coupon that was used stays, because orders name it. It can be switched off. */
export async function removeCoupon(id: string, staffId: string) {
  const { count } = await db.groceryCoupon.deleteMany({ where: { id, usedCount: 0 } })
  if (!count) {
    if (await db.groceryCoupon.count({ where: { id } })) {
      throw ApiError.conflict('This coupon was already used, so it cannot be deleted. Switch it off instead.', 'COUPON_USED')
    }
    throw ApiError.notFound('Coupon')
  }
  await recordAudit(staffId, 'grocery.coupon.delete', 'grocery_coupon', id)
}

/** Coupons a customer could use at this store today. What is in the cart is judged by `judgeCoupon`. */
export async function offers(storeId: string, now = new Date()): Promise<OfferDto[]> {
  const { AND, ...today } = onToday(dayInIndia(now))
  const rows = await db.groceryCoupon.findMany({
    where: {
      ...today,
      showInCart: true,
      AND: [
        ...AND,
        { OR: [{ storeId: null }, { storeId }] },
        { OR: [{ usageLimit: null }, { usageLimit: { gt: db.groceryCoupon.fields.usedCount } }] },
      ],
    },
    orderBy: { minOrderPaise: 'asc' },
    take: 50,
  })
  return rows.map((row) => offerSchema.parse(row))
}

/** The customer's earlier grocery orders that were not cancelled. `without` is the order being placed. */
const earlierOrders = (client: Prisma.TransactionClient, customerId: string, without?: string) =>
  ({ customerId, module: 'grocery', status: { notIn: cancelledStates }, ...(without ? { id: { not: without } } : {}) }) satisfies Prisma.OrderWhereInput

type Buyer = { customerId: string; storeId: string; itemsPaise: number; without?: string }

/** How much this code takes off for this customer, or why it takes nothing. */
export async function applyCoupon(client: Prisma.TransactionClient, code: string, buyer: Buyer, now = new Date()) {
  const where = earlierOrders(client, buyer.customerId, buyer.without)
  const [coupon, previousOrders, timesUsed] = [
    await client.groceryCoupon.findUnique({ where: { code } }),
    await client.order.count({ where }),
    await client.groceryOrder.count({ where: { order: where, bill: { path: ['couponCode'], equals: code } } }),
  ]
  const judged = coupon && { ...coupon, discountType: coupon.discountType as CouponDto['discountType'] }
  return judgeCoupon(judged, { storeId: buyer.storeId, itemsPaise: buyer.itemsPaise, previousOrders, timesUsed }, now)
}

/** The running cashback offer that gives this customer the most. */
export async function bestCashback(client: Prisma.TransactionClient, buyer: Buyer, now = new Date()) {
  const best = { cashbackPaise: 0, cashbackOfferId: '' }
  const offers = await client.groceryCashbackOffer.findMany({ where: { isActive: true }, take: 100 })
  if (!offers.length) return best
  const where = earlierOrders(client, buyer.customerId, buyer.without)
  const previousOrders = await client.order.count({ where })
  for (const offer of offers) {
    const timesUsed = await client.groceryOrder.count({ where: { order: where, bill: { path: ['cashbackOfferId'], equals: offer.id } } })
    const paise = judgeCashback(
      { ...offer, discountType: offer.discountType as CouponDto['discountType'] },
      { storeId: buyer.storeId, itemsPaise: buyer.itemsPaise, previousOrders, timesUsed },
      now
    )
    if (paise > best.cashbackPaise) Object.assign(best, { cashbackPaise: paise, cashbackOfferId: offer.id })
  }
  return best
}

/* ---------- Banners ---------- */

export const banners = async (): Promise<AdminBannerDto[]> =>
  (await db.groceryBanner.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }], take: 200 })).map((row) =>
    adminBannerSchema.parse(row)
  )

/** What customers get. A banner of a store or category that is hidden now would lead nowhere, so it is left out. */
export async function liveBanners(now = new Date()): Promise<BannerDto[]> {
  const rows = await db.groceryBanner.findMany({
    where: onToday(dayInIndia(now)),
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    take: 20,
  })
  const idsOf = (kind: string) => rows.flatMap((row) => (row.linkType === kind && row.linkId ? [row.linkId] : []))
  const [stores, categories] = await Promise.all([
    db.groceryStore.findMany({ where: { id: { in: idsOf('store') }, isActive: true }, select: { id: true } }),
    db.groceryCategory.findMany({ where: { id: { in: idsOf('category') }, isActive: true }, select: { id: true } }),
  ])
  const open = new Set([...stores, ...categories].map((row) => row.id))
  return rows.filter((row) => row.linkType === 'none' || open.has(row.linkId ?? '')).map((row) => bannerSchema.parse(row))
}

export async function saveBanner(id: string | null, staffId: string, input: BannerInput): Promise<AdminBannerDto> {
  const target = { id: input.linkId ?? '' }
  const found =
    input.linkType === 'none' ||
    (input.linkType === 'store' ? await db.groceryStore.count({ where: target }) : await db.groceryCategory.count({ where: target }))
  if (!found) throw ApiError.validation({ linkId: `Choose a ${input.linkType} that exists.` })
  if (id && !(await db.groceryBanner.count({ where: { id } }))) throw ApiError.notFound('Banner')
  const data = { ...input, linkId: input.linkType === 'none' ? null : input.linkId }
  const row = id ? await db.groceryBanner.update({ where: { id }, data }) : await db.groceryBanner.create({ data })
  await recordAudit(staffId, `grocery.banner.${id ? 'update' : 'create'}`, 'grocery_banner', row.id, data)
  return adminBannerSchema.parse(row)
}

/** Really deleted: nothing else points at a banner. The picture stays in file storage. */
export async function removeBanner(id: string, staffId: string) {
  const { count } = await db.groceryBanner.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Banner')
  await recordAudit(staffId, 'grocery.banner.delete', 'grocery_banner', id)
}

/* ---------- Campaigns ---------- */

async function toCampaignDtos(rows: GroceryCampaign[]): Promise<CampaignDto[]> {
  const packs = await db.groceryPack.findMany({
    where: { id: { in: rows.flatMap((row) => row.packId ?? []) } },
    include: { product: { include: { store: { select: { name: true } } } } },
  })
  const packOf = new Map(packs.map((pack) => [pack.id, pack]))
  return rows.map((row) => {
    const pack = row.packId ? packOf.get(row.packId) : undefined
    return {
      id: row.id,
      kind: row.kind as CampaignDto['kind'],
      title: row.title,
      startDay: row.startDay,
      endDay: row.endDay,
      startTime: row.startTime,
      endTime: row.endTime,
      packId: row.packId,
      pricePaise: row.pricePaise,
      isActive: row.isActive,
      product: pack
        ? { name: pack.product.name, packLabel: pack.label, storeName: pack.product.store.name, pricePaise: pack.pricePaise }
        : null,
    }
  })
}

export const campaigns = async (kind: CampaignDto['kind']) =>
  toCampaignDtos(await db.groceryCampaign.findMany({ where: { kind }, ...newest }))

export async function saveCampaign(id: string | null, staffId: string, input: CampaignInput): Promise<CampaignDto> {
  if (id && !(await db.groceryCampaign.count({ where: { id, kind: input.kind } }))) throw ApiError.notFound('Campaign')
  // Switching off must work even when the pack is gone or became cheaper since.
  if (input.kind === 'product' && input.isActive) {
    const pack = await db.groceryPack.findUnique({ where: { id: input.packId ?? '' } })
    if (!pack) throw ApiError.validation({ packId: 'Choose a product.' })
    if (input.pricePaise >= pack.pricePaise) {
      throw ApiError.validation({ pricePaise: `Enter less than the normal price of Rs ${(pack.pricePaise / 100).toFixed(2)}.` })
    }
  }
  const data = input.kind === 'basic' ? { ...input, packId: null, pricePaise: 0 } : input
  const row = id ? await db.groceryCampaign.update({ where: { id }, data }) : await db.groceryCampaign.create({ data })
  await recordAudit(staffId, `grocery.campaign.${id ? 'update' : 'create'}`, 'grocery_campaign', row.id, data)
  return (await toCampaignDtos([row]))[0]!
}

export async function removeCampaign(id: string, staffId: string) {
  const { count } = await db.groceryCampaign.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Campaign')
  await recordAudit(staffId, 'grocery.campaign.delete', 'grocery_campaign', id)
}

/** The lowest running campaign price of each of these packs. For the code that prices a cart. */
export async function campaignPrices(packIds: string[], now = new Date()): Promise<Map<string, number>> {
  const rows = await db.groceryCampaign.findMany({ where: { kind: 'product', packId: { in: packIds }, isActive: true } })
  const prices = new Map<string, number>()
  for (const row of rows) {
    if (row.packId && isRunning(row, now)) prices.set(row.packId, Math.min(row.pricePaise, prices.get(row.packId) ?? Infinity))
  }
  return prices
}

/** The named periods that run now, for the customer app to announce. A product campaign shows in the price itself. */
export async function liveCampaigns(now = new Date()) {
  const rows = await db.groceryCampaign.findMany({ where: { kind: 'basic', isActive: true }, take: 100 })
  return rows.filter((row) => isRunning(row, now)).map(({ id, title, endDay, endTime }) => ({ id, title, endDay, endTime }))
}

/* ---------- Cashback ---------- */

export const cashbacks = async (): Promise<CashbackDto[]> =>
  (await db.groceryCashbackOffer.findMany(newest)).map((row) => cashbackSchema.parse(row))

export async function saveCashback(id: string | null, staffId: string, input: CashbackInput): Promise<CashbackDto> {
  if (id && !(await db.groceryCashbackOffer.count({ where: { id } }))) throw ApiError.notFound('Cashback offer')
  const row = id
    ? await db.groceryCashbackOffer.update({ where: { id }, data: input })
    : await db.groceryCashbackOffer.create({ data: input })
  await recordAudit(staffId, `grocery.cashback.${id ? 'update' : 'create'}`, 'grocery_cashback_offer', row.id, input)
  return cashbackSchema.parse(row)
}

export async function removeCashback(id: string, staffId: string) {
  const { count } = await db.groceryCashbackOffer.deleteMany({ where: { id } })
  if (!count) throw ApiError.notFound('Cashback offer')
  await recordAudit(staffId, 'grocery.cashback.delete', 'grocery_cashback_offer', id)
}

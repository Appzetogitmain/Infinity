import type { AnswerService, AnswerShop, AdminShop } from '@contracts/laundry/admin'
import { bookableIds, preferenceIds, serviceIds, services, type FindShops, type PlanDto, type PreferenceId, type RateDto, type ReviewDto, type ServiceId, type ShopCard, type ShopPage, type Unit } from '@contracts/laundry'
import { offeredSchema, type CheckedShop, type OwnShop, type Role, type SavePlan, type SaveRate, type SaveServices } from '@contracts/laundry/partner'
import { isOver, laundryStates } from '@contracts/laundry/states'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { dateOf, startOfDate } from '@/core/booking/hours'
import { boxAround, metersBetween } from '@/core/location/geo'
import { decideApplication } from '@/core/partners-kyc/partners.service'
import type { LaundryPlan, LaundryRate, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { firstWindow, HOUR, type ShopTimes } from './rules'

/** Shops, what they offer and what it costs. */

const MAX_SHOPS = 20
const MAX_RATES = 400
/** Sold now. */
export const live = { isOn: true, approvalStatus: 'approved' } as const
export const openStates = laundryStates.filter((state) => !isOver(state))

export const withShop = {
  services: true, closures: { orderBy: { day: 'asc' } }, rates: { where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }, plans: { where: { isActive: true }, orderBy: { pricePaise: 'asc' } },
} as const satisfies Prisma.LaundryShopInclude
export type ShopRow = Prisma.LaundryShopGetPayload<{ include: typeof withShop }>

export const dayText = (date: Date) => date.toISOString().slice(0, 10)
export const toDay = (day: string) => new Date(`${day}T00:00:00Z`)
export const timesOf = (shop: Pick<ShopRow, 'openTime' | 'closeTime' | 'daysOff' | 'closures'>): ShopTimes => ({
  openTime: shop.openTime, closeTime: shop.closeTime, daysOff: shop.daysOff, closedDays: shop.closures.map(({ day }) => dayText(day)),
})
export const preferencesOf = (shop: { preferences: Prisma.JsonValue }) =>
  preferenceIds.flatMap((id) => {
    const pricePaise = (shop.preferences as Partial<Record<PreferenceId, number>>)[id]
    return pricePaise === undefined ? [] : [{ id, pricePaise }]
  })
export const addressOf = (shop: { addressLine: string; area: string; city: string }) => [shop.addressLine, shop.area, shop.city].filter(Boolean).join(', ')
const stars = ({ ratingSum, ratingCount }: { ratingSum: number; ratingCount: number }) => (ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0)
const inOrder = (a: { service: string }, b: { service: string }) => serviceIds.indexOf(a.service as ServiceId) - serviceIds.indexOf(b.service as ServiceId)

export const rateDto = (row: LaundryRate): RateDto => ({
  id: row.id, service: row.service as ServiceId, name: row.name, group: row.group as RateDto['group'], unit: row.unit as RateDto['unit'], pricePaise: row.pricePaise, expressPaise: row.expressPaise, minimum: row.minimum,
  isActive: row.isActive,
})
export const planDto = ({ id, name, about, pricePaise, days, grams, pieces, pickups, extraKgPaise, maxPauseDays, isActive }: LaundryPlan): PlanDto => ({
  id, name, about, pricePaise, days, grams, pieces, pickups, extraKgPaise, maxPauseDays, isActive,
})

/* ---------- For customers ---------- */

function card(shop: ShopRow, from: { latitude: number; longitude: number }, isFavourite: boolean, service?: ServiceId, unit?: Unit): ShopCard {
  const sold = shop.services.filter((one) => one.isOn && one.approvalStatus === 'approved').sort(inOrder)
  const names = sold.map((one) => one.service as ServiceId)
  const wanted = shop.rates.filter((rate) => (service ? rate.service === service : names.includes(rate.service as ServiceId)) && (!unit || rate.unit === unit))
  const priced = wanted.filter(({ unit }) => unit !== 'quote').sort((a, b) => a.pricePaise - b.pricePaise)[0] ?? wanted[0]
  const now = Date.now()
  const clock = new Date(now + 330 * 60_000).toISOString().slice(11, 16)
  const times = timesOf(shop)
  const next = firstWindow(times, now + HOUR)
  const isToday = next?.day === dateOf(now) || firstWindow(times, startOfDate(dateOf(now)))?.day === dateOf(now)
  return {
    id: shop.id, name: shop.name, photo: shop.photos[0] ?? '', area: shop.area, city: shop.city, rating: stars(shop), ratingCount: shop.ratingCount, distanceKm: Math.round(metersBetween(shop, from) / 100) / 10,
    isOpen: isToday && clock >= shop.openTime && clock < shop.closeTime, isEco: shop.isEco, hasExpress: shop.expressHours > 0 && (shop.expressBps > 0 || shop.rates.some((rate) => rate.expressPaise > 0)),
    hasPlans: shop.plans.length > 0 && names.includes('subscription'), isFavourite, services: names, from: priced ? { pricePaise: priced.pricePaise, unit: priced.unit as RateDto['unit'] } : null,
    hours: Math.min(...sold.filter((one) => (service ? one.service === service : services[one.service as ServiceId].places.length > 0)).map(({ hours }) => hours), 720),
    minimumPaise: shop.minimumPaise, pickupPaise: shop.pickupPaise, freeFromPaise: shop.freeFromPaise, nextPickup: next,
  }
}

const favouritesOf = async (customerId: string) => new Set((await db.laundryFavourite.findMany({ where: { customerId }, select: { shopId: true } })).map(({ shopId }) => shopId))

export async function find(customerId: string, { latitude, longitude, service, search, sort, only, unit }: FindShops) {
  const from = { latitude, longitude }
  const word = search.toLowerCase()
  const [rows, favourites] = await Promise.all([
    db.laundryShop.findMany({ where: { isActive: true, approvalStatus: 'approved', ...boxAround(from, 50), services: { some: { ...live, ...(service ? { service } : {}) } } }, include: withShop, take: 500 }),
    favouritesOf(customerId),
  ])
  return rows
    .filter((shop) => metersBetween(shop, from) <= shop.radiusKm * 1000)
    .map((shop) => ({ shop, card: card(shop, from, favourites.has(shop.id), service, unit) }))
    .filter(({ card: one }) => !unit || one.from !== null)
    .filter(({ shop, card: one }) => !word || [shop.name, shop.area, ...one.services.map((id) => services[id].name), ...shop.rates.map(({ name }) => name)].some((name) => name.toLowerCase().includes(word)))
    .map(({ card: one }) => one)
    .filter((one) => (!only.includes('open') || one.isOpen) && (!only.includes('express') || one.hasExpress) && (!only.includes('plans') || one.hasPlans) && (!only.includes('eco') || one.isEco) && (!only.includes('fast') || one.hours <= 24))
    .filter((one) => (!only.includes('free') || one.pickupPaise === 0 || one.freeFromPaise > 0) && (!only.includes('saved') || one.isFavourite))
    .sort((a, b) => (sort === 'rating' ? b.rating - a.rating : sort === 'price' ? (a.from?.pricePaise ?? Infinity) - (b.from?.pricePaise ?? Infinity) : 0) || a.distanceKm - b.distanceKm)
    .slice(0, 100)
}

export async function mustSellShop(shopId: string, client: Prisma.TransactionClient = db): Promise<ShopRow> {
  const shop = await client.laundryShop.findFirst({ where: { id: shopId, isActive: true, approvalStatus: 'approved' }, include: withShop })
  if (!shop) throw ApiError.notFound('Shop')
  return shop
}

const firstName = (name: string) => name.split(' ')[0] || 'Customer'
export async function reviewsOf(shopId: string, take = 20): Promise<ReviewDto[]> {
  const rows = await db.laundryReview.findMany({ where: { shopId, isHidden: false }, orderBy: { createdAt: 'desc' }, take })
  const people = await db.account.findMany({ where: { id: { in: rows.map(({ customerId }) => customerId) } }, select: { id: true, name: true } })
  return rows.map((row) => ({
    id: row.orderId, name: firstName(people.find(({ id }) => id === row.customerId)?.name ?? ''), stars: row.stars, text: row.text, reply: row.reply, createdAt: row.createdAt.toISOString(),
  }))
}

export async function page(customerId: string, shopId: string, from?: { latitude: number; longitude: number }): Promise<ShopPage> {
  const [shop, favourites, reviews] = await Promise.all([mustSellShop(shopId), favouritesOf(customerId), reviewsOf(shopId)])
  const one = card(shop, from ?? shop, favourites.has(shopId))
  const offers = shop.services.filter(({ isOn, approvalStatus }) => isOn && approvalStatus === 'approved').sort(inOrder)
  return {
    ...one, about: shop.about, address: addressOf(shop), phone: shop.phone, location: { latitude: shop.latitude, longitude: shop.longitude }, photos: shop.photos, openTime: shop.openTime, closeTime: shop.closeTime,
    daysOff: shop.daysOff, pickupBy: shop.pickupBy as ShopPage['pickupBy'], returnBy: shop.returnBy as ShopPage['returnBy'], takesSelfDrop: shop.takesSelfDrop, takesCash: shop.takesCash, returnPaise: shop.returnPaise,
    expressBps: shop.expressBps, expressHours: shop.expressHours, damagePolicy: shop.damagePolicy, guessGrams: shop.guessGrams,
    offers: offers.map(({ service, places, hours }) => ({ service: service as ServiceId, places: places as ('shop' | 'home')[], hours })),
    rates: shop.rates.filter(({ service }) => one.services.includes(service as ServiceId)).map(rateDto), plans: one.hasPlans ? shop.plans.map(planDto) : [], reviews, preferences: preferencesOf(shop),
  }
}

export async function setFavourite(customerId: string, shopId: string, isFavourite: boolean) {
  if (!isFavourite) return void (await db.laundryFavourite.deleteMany({ where: { customerId, shopId } }))
  await mustSellShop(shopId)
  await db.laundryFavourite.createMany({ data: [{ customerId, shopId }], skipDuplicates: true })
}

/* ---------- For the owner ---------- */

const whole = { ...withShop, rates: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }, plans: { orderBy: { pricePaise: 'asc' } } } as const satisfies Prisma.LaundryShopInclude

/** What has to be filled in before an admin looks at it. */
function missingOf(shop: ShopRow) {
  const on = shop.services.filter(({ isOn }) => isOn)
  const priced = new Set(shop.rates.filter(({ isActive }) => isActive).map(({ service }) => service))
  return [
    ...(on.length ? [] : ['Choose at least one service.']),
    ...(shop.photos.length ? [] : ['Add a photo of the shop.']),
    ...on.filter(({ service }) => bookableIds.includes(service as ServiceId) && !priced.has(service)).map(({ service }) => `Add a price for ${services[service as ServiceId].name}.`),
    ...(on.some(({ service }) => service === 'subscription') && !shop.plans.some(({ isActive }) => isActive) ? ['Add a plan for Subscription Laundry.'] : []),
    ...(shop.pickupBy === 'counter' && !shop.takesSelfDrop && on.some(({ places }) => places.includes('shop')) ? ['Say how things reach you: a rider, your own staff or self-drop.'] : []),
  ]
}

const base = (shop: ShopRow) => ({
  id: shop.id, name: shop.name, about: shop.about, ownerName: shop.ownerName, phone: shop.phone, addressLine: shop.addressLine, area: shop.area, city: shop.city, state: shop.state, pincode: shop.pincode,
  location: { latitude: shop.latitude, longitude: shop.longitude }, photos: shop.photos, openTime: shop.openTime, closeTime: shop.closeTime, daysOff: shop.daysOff, radiusKm: shop.radiusKm,
  pickupBy: shop.pickupBy as OwnShop['pickupBy'], returnBy: shop.returnBy as OwnShop['returnBy'], takesSelfDrop: shop.takesSelfDrop, takesCash: shop.takesCash, isEco: shop.isEco, pickupPaise: shop.pickupPaise,
  returnPaise: shop.returnPaise, freeFromPaise: shop.freeFromPaise, minimumPaise: shop.minimumPaise, ordersPerWindow: shop.ordersPerWindow, gramsPerDay: shop.gramsPerDay, guessGrams: shop.guessGrams,
  expressBps: shop.expressBps, expressHours: shop.expressHours, damagePolicy: shop.damagePolicy, preferences: preferencesOf(shop), isActive: shop.isActive, approvalStatus: shop.approvalStatus as OwnShop['approvalStatus'],
  rejectionReason: shop.rejectionReason, rating: stars(shop), ratingCount: shop.ratingCount, missing: missingOf(shop),
})
const offered = (shop: ShopRow) =>
  [...shop.services].sort(inOrder).map((row) => ({
    service: row.service as ServiceId, isOn: row.isOn, approvalStatus: row.approvalStatus as 'pending', rejectionReason: row.rejectionReason, places: row.places as ('shop' | 'home')[], hours: row.hours,
    rates: shop.rates.filter((rate) => rate.service === row.service && rate.isActive).length, commissionBps: row.commissionBps,
  }))
/** The rate that was agreed is for the admin only: the owner sees the commission on the earnings page. */
const ownDto = (shop: ShopRow, role: Role): OwnShop => ({ ...base(shop), role, services: offered(shop).map((one) => offeredSchema.parse(one)) })

export async function getOwn(shopId: string, role: Role) {
  return ownDto(await db.laundryShop.findUniqueOrThrow({ where: { id: shopId }, include: whole }), role)
}

/** Own shops first, then those where this person works. */
export async function listOwn(account: { id: string; phone: string }): Promise<OwnShop[]> {
  const [own, jobs] = await Promise.all([
    db.laundryShop.findMany({ where: { ownerId: account.id }, include: whole, orderBy: { createdAt: 'asc' } }),
    db.laundryStaff.findMany({ where: { phone: account.phone, status: 'active', shop: { ownerId: { not: account.id } } }, include: { shop: { include: whole } } }),
  ])
  return [...own.map((shop) => ownDto(shop, 'owner')), ...jobs.map(({ shop, role }) => ownDto(shop, role as Role))]
}

const toRow = ({ location, preferences, ...rest }: CheckedShop) => ({ ...rest, ...location, preferences: Object.fromEntries(preferences.map(({ id, pricePaise }) => [id, pricePaise])) })

export async function create(ownerId: string, input: CheckedShop) {
  if ((await db.laundryShop.count({ where: { ownerId } })) >= MAX_SHOPS) throw ApiError.conflict(`At most ${MAX_SHOPS} shops.`, 'TOO_MANY')
  const { id } = await db.laundryShop.create({ data: { ownerId, ...toRow(input) } })
  return getOwn(id, 'owner')
}

/** Moving an approved shop to another place needs a new look: customers near the old place chose it. */
export async function update(shopId: string, actorId: string, role: Role, input: CheckedShop) {
  const before = await db.laundryShop.findUniqueOrThrow({ where: { id: shopId } })
  const isMoved = before.approvalStatus === 'approved' && metersBetween(before, input.location) > 500
  await db.laundryShop.update({ where: { id: shopId }, data: { ...toRow(input), ...(isMoved ? { approvalStatus: 'pending', isActive: false, requestedAt: new Date() } : {}) } })
  await recordAudit(actorId, 'laundry.shop.save', 'laundry_shop', shopId, { isMoved })
  return getOwn(shopId, role)
}

/** Sends the shop to an admin. A draft can stay open as long as the owner wants. */
export async function submit(shopId: string, role: Role) {
  const shop = await getOwn(shopId, role)
  if (!['draft', 'rejected'].includes(shop.approvalStatus)) throw ApiError.conflict('This shop was sent already.', 'ALREADY_SENT')
  if (shop.missing.length) throw new ApiError(422, shop.missing.join(' '), 'NOT_READY')
  await db.laundryShop.update({ where: { id: shopId }, data: { approvalStatus: 'pending', rejectionReason: '', requestedAt: new Date() } })
  return getOwn(shopId, role)
}

/** Takes new orders or not. Work that was accepted goes on. */
export async function setOpen(shopId: string, role: Role, isOn: boolean) {
  const { count } = await db.laundryShop.updateMany({ where: { id: shopId, approvalStatus: 'approved' }, data: { isActive: isOn } })
  if (!count) throw ApiError.conflict('An admin has to approve the shop first.', 'NOT_APPROVED')
  return getOwn(shopId, role)
}

/**
 * The services of the shop. One that is left out is switched off and never deleted: orders and plans that were sold stay
 * as they are. A new one waits for an admin.
 */
export async function saveServices(shopId: string, actorId: string, role: Role, input: SaveServices) {
  for (const { service, places } of input.services) {
    const known = services[service].places
    if (known.length && (!places.length || places.some((place) => !known.includes(place)))) throw ApiError.validation({ services: `Say where you do ${services[service].name}.` })
  }
  await db.$transaction(async (tx) => {
    await tx.laundryService.updateMany({ where: { shopId, service: { notIn: input.services.map(({ service }) => service) } }, data: { isOn: false } })
    for (const { service, places, hours } of input.services) {
      const before = await tx.laundryService.findUnique({ where: { shopId_service: { shopId, service } } })
      const again = before?.approvalStatus === 'rejected' ? { approvalStatus: 'pending', rejectionReason: '' } : {}
      await tx.laundryService.upsert({ where: { shopId_service: { shopId, service } }, create: { shopId, service, places, hours }, update: { places, hours, isOn: true, ...again } })
    }
  })
  await recordAudit(actorId, 'laundry.services.save', 'laundry_shop', shopId, input)
  return getOwn(shopId, role)
}

/* ---------- Prices, plans and days off ---------- */

export const listRates = async (shopId: string) => (await db.laundryRate.findMany({ where: { shopId }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] })).map(rateDto)

export async function saveRate(shopId: string, id: string | null, input: SaveRate) {
  if (!services[input.service].units.includes(input.unit)) throw ApiError.validation({ unit: `${services[input.service].name} is not sold like this.` })
  if (!(await db.laundryService.count({ where: { shopId, service: input.service } }))) throw ApiError.validation({ service: 'Add this service to your shop first.' })
  if (id) {
    const { count } = await db.laundryRate.updateMany({ where: { id, shopId }, data: input })
    if (!count) throw ApiError.notFound('Price')
  } else {
    if ((await db.laundryRate.count({ where: { shopId } })) >= MAX_RATES) throw ApiError.conflict(`At most ${MAX_RATES} prices.`, 'TOO_MANY')
    await db.laundryRate.create({ data: { shopId, ...input } })
  }
  return listRates(shopId)
}

export const listPlans = async (shopId: string) => (await db.laundryPlan.findMany({ where: { shopId }, orderBy: { pricePaise: 'asc' } })).map(planDto)
/** Plans that were sold keep what they had: a customer's plan has its own copy. */
export async function savePlan(shopId: string, id: string | null, input: SavePlan) {
  if (id) {
    const { count } = await db.laundryPlan.updateMany({ where: { id, shopId }, data: input })
    if (!count) throw ApiError.notFound('Plan')
  } else await db.laundryPlan.create({ data: { shopId, ...input } })
  return listPlans(shopId)
}

const closuresOf = async (shopId: string) =>
  (await db.laundryClosure.findMany({ where: { shopId, day: { gte: toDay(dateOf(Date.now())) } }, orderBy: { day: 'asc' } })).map(({ id, day, reason }) => ({ id, day: dayText(day), reason }))
/** A closed day takes no new bookings. The answer says how many orders of that day the shop still has to move. */
export async function closeDay(shopId: string, day: string, reason: string) {
  if (day < dateOf(Date.now())) throw ApiError.validation({ day: 'This day is over.' })
  await db.laundryClosure.upsert({ where: { shopId_day: { shopId, day: toDay(day) } }, create: { shopId, day: toDay(day), reason }, update: { reason } })
  return closures(shopId)
}
export async function openDay(shopId: string, id: string) {
  await db.laundryClosure.deleteMany({ where: { id, shopId } })
  return closures(shopId)
}
export async function closures(shopId: string) {
  const days = await closuresOf(shopId)
  const affected = await Promise.all(
    days.map(({ day }) => {
      const span = { gte: new Date(startOfDate(day)), lt: new Date(startOfDate(day) + 24 * HOUR) }
      return db.laundryOrder.count({ where: { shopId, order: { status: { in: openStates } }, OR: [{ startAt: span }, { dueAt: span }] } })
    })
  )
  return days.map((one, i) => ({ ...one, orders: affected[i]! }))
}

/* ---------- For the admin ---------- */

async function adminDtos(rows: ShopRow[]): Promise<AdminShop[]> {
  const [signups, open] = await Promise.all([
    db.partnerApplication.findMany({ where: { service: 'laundry', accountId: { in: rows.map(({ ownerId }) => ownerId) } }, select: { id: true, accountId: true, status: true } }),
    db.laundryOrder.groupBy({ by: ['shopId'], where: { shopId: { in: rows.map(({ id }) => id) }, order: { status: { in: openStates } } }, _count: true }),
  ])
  return rows.map((shop) => {
    const signup = signups.find(({ accountId }) => accountId === shop.ownerId)
    return {
      ...base(shop), services: offered(shop), requestedAt: shop.requestedAt?.toISOString() ?? null, openOrders: open.find(({ shopId }) => shopId === shop.id)?._count ?? 0,
      signup: signup ? { id: signup.id, status: signup.status as 'pending' } : null,
    }
  })
}
export const adminList = async () => adminDtos(await db.laundryShop.findMany({ where: { approvalStatus: { not: 'draft' } }, include: whole, orderBy: { requestedAt: 'desc' }, take: 2000 }))
async function adminOne(id: string) {
  const row = await db.laundryShop.findUnique({ where: { id }, include: whole })
  if (!row) throw ApiError.notFound('Shop')
  return (await adminDtos([row]))[0]!
}

/** One answer for the shop, the services that wait and the papers of the sign-up. */
export async function answer(id: string, staffId: string, { answer: what, reason }: AnswerShop) {
  const shop = await adminOne(id)
  const from = { approve: ['pending', 'rejected'], reject: ['pending'], suspend: ['approved'], restore: ['suspended'] }[what]
  if (!from.includes(shop.approvalStatus)) throw ApiError.conflict('This shop was just updated. Please refresh.', 'SHOP_CHANGED')
  if (what === 'approve') {
    if (shop.missing.length) throw new ApiError(422, `Not ready: ${shop.missing.join(' ')}`, 'NOT_READY')
    // Papers that were sent back, or never sent, have to come first. The core refuses when one is missing or has expired.
    if (shop.signup && !['pending', 'approved'].includes(shop.signup.status)) throw ApiError.conflict('The papers of the sign-up were sent back or not sent yet. The owner must send them first.', 'PAPERS_SENT_BACK')
    // Each paper needs its own answer before, so nobody is approved with papers that no one opened.
    if (shop.signup?.status === 'pending') await decideApplication(shop.signup.id, staffId, { decision: 'approve' }, { papersFirst: true })
    await db.laundryService.updateMany({ where: { shopId: id, isOn: true, approvalStatus: 'pending' }, data: { approvalStatus: 'approved' } })
  }
  const approvalStatus = { approve: 'approved', reject: 'rejected', suspend: 'suspended', restore: 'approved' }[what]
  await db.laundryShop.update({ where: { id }, data: { approvalStatus, rejectionReason: reason, isActive: approvalStatus === 'approved' } })
  await recordAudit(staffId, `laundry.shop.${what}`, 'laundry_shop', id, { reason, openOrders: shop.openOrders })
  return adminOne(id)
}

export async function answerService(id: string, service: ServiceId, staffId: string, { isApproved, reason, commissionBps }: AnswerService) {
  const { count } = await db.laundryService.updateMany({
    where: { shopId: id, service }, data: { approvalStatus: isApproved ? 'approved' : 'rejected', rejectionReason: isApproved ? '' : reason, commissionBps },
  })
  if (!count) throw ApiError.notFound('Service')
  await recordAudit(staffId, 'laundry.service.answer', 'laundry_shop', id, { service, isApproved, reason, commissionBps })
  return adminOne(id)
}

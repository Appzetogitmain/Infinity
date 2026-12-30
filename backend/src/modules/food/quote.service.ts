import { deliveryPayOf } from '@contracts/captain-pay'
import type { Cart, FoodSettings, Quote, SoldLine } from '@contracts/food'
import { db } from '@/config/database'
import { getCaptainPay } from '@/core/settings/captain-pay'
import type { FoodCoupon, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { computeBill, share } from './bill'
import { cancelledStates } from './food.flow'
import { closedReason, describeServing, isServedNow } from './hours'
import { distanceKm, judgeCoupon, pricePackaging, priceTrip } from './pricing'
import { radiusOf } from './restaurants.service'
import { getSettings } from './settings.service'
import { check } from './zones.service'

/** Rs 10 lakh. */
const MAX_ORDER_PAISE = 100_000_000

type Client = Prisma.TransactionClient | typeof db

/** How often this customer has ordered and used this coupon. Cancelled orders do not count. */
export async function couponHistory(client: Client, customerId: string, coupon: FoodCoupon | null) {
  const happened = { module: 'food', customerId, status: { notIn: cancelledStates } }
  const [previousOrders, timesUsed] = await Promise.all([
    client.order.count({ where: happened }),
    coupon ? client.order.count({ where: { ...happened, food: { couponId: coupon.id } } }) : 0,
  ])
  return { previousOrders, timesUsed }
}

const unavailable = (name: string) =>
  ApiError.conflict(`"${name}" is currently unavailable.`, 'ITEM_UNAVAILABLE')

/** Reads every name and price from the menu. The app only says what and how many. */
async function readLines(cart: Cart, settings: FoodSettings, restaurantIncludesGst: boolean) {
  const items = await db.foodItem.findMany({
    where: { id: { in: cart.lines.map((line) => line.itemId) }, restaurantId: cart.restaurantId },
    include: { variants: true, category: true, addons: { include: { addon: true } } },
  })
  const byId = new Map(items.map((item) => [item.id, item]))

  return cart.lines.map((line) => {
    const item = byId.get(line.itemId)
    if (!item || item.isDeleted || item.approvalStatus !== 'approved') {
      throw ApiError.conflict('An item in your cart is no longer on the menu.', 'ITEM_UNAVAILABLE')
    }
    if (!item.isAvailable || !item.category.isActive || item.category.approvalStatus !== 'approved') throw unavailable(item.name)
    if (!isServedNow(item)) {
      throw ApiError.conflict(`"${item.name}" is ${describeServing(item)}.`, 'ITEM_UNAVAILABLE')
    }

    const variant = item.variants.find((v) => v.id === line.variantId)
    if (line.variantId && !variant) {
      throw ApiError.conflict(`The chosen size of "${item.name}" is not available.`, 'ITEM_UNAVAILABLE')
    }
    if (!variant && item.variants.length) {
      throw new ApiError(400, `Choose a size for "${item.name}".`, 'SIZE_NEEDED')
    }

    const label = variant ? `${item.name} (${variant.name})` : item.name
    const min = variant?.minQuantity ?? item.minQuantity
    const max = Math.min((variant?.maxQuantity ?? item.maxQuantity) || Infinity, settings.maxQuantityPerItem)
    if (line.quantity < min) throw new ApiError(400, `You need to order at least ${min} of "${label}".`, 'MIN_QUANTITY')
    if (line.quantity > max) throw new ApiError(400, `You can order at most ${max} of "${label}".`, 'MAX_QUANTITY')

    const addons = line.addons.map(({ id, quantity }) => {
      const addon = item.addons.find((a) => a.addonId === id)?.addon
      if (!addon || addon.isDeleted || !addon.isAvailable || addon.approvalStatus !== 'approved') {
        throw ApiError.conflict(`A chosen add-on is no longer available for "${item.name}".`, 'ITEM_UNAVAILABLE')
      }
      return { name: addon.name, pricePaise: addon.pricePaise, quantity }
    })
    const sold: SoldLine = {
      itemId: item.id,
      name: item.name,
      variantName: variant?.name ?? '',
      foodType: item.foodType,
      pricePaise: variant?.pricePaise ?? item.pricePaise,
      quantity: line.quantity,
      addons,
    }
    const unit = sold.pricePaise + addons.reduce((sum, a) => sum + a.pricePaise * a.quantity, 0)
    return {
      sold,
      totalPaise: unit * line.quantity,
      includesGst: item.priceIncludesGst ?? restaurantIncludesGst,
      isFreeDelivery: item.isFreeDelivery,
      packaging: {
        itemId: item.id,
        quantity: line.quantity,
        packagingPaise: item.packagingPaise,
        packagingUnits: item.packagingUnits,
      },
    }
  })
}

/** Everything the customer sees before "Place order", and exactly what the order is made from. */
export async function priceCart(customerId: string, cart: Cart) {
  const [settings, captainPay, restaurant, coupon] = await Promise.all([
    getSettings(),
    getCaptainPay(),
    db.foodRestaurant.findFirst({ where: { id: cart.restaurantId, status: 'approved', isActive: true } }),
    cart.couponCode ? db.foodCoupon.findUnique({ where: { code: cart.couponCode } }) : null,
  ])
  if (!restaurant) throw ApiError.notFound('Restaurant')

  const lines = await readLines(cart, settings, restaurant.priceIncludesGst)
  const itemsPaise = lines.reduce((sum, line) => sum + line.totalPaise, 0)
  if (itemsPaise > MAX_ORDER_PAISE) throw new ApiError(400, 'This order is too large. Please order less.', 'ORDER_TOO_LARGE')
  const { isTakeaway, location } = cart
  if (!isTakeaway && !location) throw ApiError.validation({ address: 'Choose where we should deliver.' })
  const km = location ? distanceKm(restaurant, location) : 0
  // Nobody carries a takeaway, so there is no trip to pay and nobody to tip.
  const trip = isTakeaway ? { feePaise: 0, riderPaise: 0 } : priceTrip(settings.delivery, km)
  const tipPaise = isTakeaway ? 0 : cart.tipPaise

  // Free when every item has free delivery, or when the order is near and big enough.
  const { freeDelivery, riderIncentive } = settings
  const isFree =
    lines.every((line) => line.isFreeDelivery) ||
    (freeDelivery.isEnabled && km <= freeDelivery.maxDistanceKm && itemsPaise >= freeDelivery.minOrderPaise)

  const couponAnswer = cart.couponCode
    ? judgeCoupon(coupon, {
        restaurantId: restaurant.id,
        itemsPaise,
        ...(await couponHistory(db, customerId, coupon)),
      })
    : null

  const priced = computeBill({
    itemsPaise,
    inclusivePaise: lines.reduce((sum, line) => sum + (line.includesGst ? line.totalPaise : 0), 0),
    packagingPaise: pricePackaging(settings.packaging, lines.map((line) => line.packaging)),
    packagingIncludesGst: restaurant.priceIncludesGst,
    couponPaise: couponAnswer?.discountPaise ?? 0,
    deliveryPaise: isFree ? 0 : trip.feePaise,
    waivedDeliveryPaise: isFree ? trip.feePaise : 0,
    platformFeePaise: settings.platformFeePaise,
    tipPaise,
    gstBps: settings.gstBps,
    platformFeeGstBps: settings.platformFeeGstBps,
  })

  // The one rule of Global > Captain Commission, once it is saved. Until then, Food's own. A takeaway has no captain.
  const deliveryPay = captainPay.delivery
    ? deliveryPayOf(captainPay.delivery, km, itemsPaise)
    : trip.riderPaise +
      (riderIncentive.isEnabled && itemsPaise >= riderIncentive.minOrderPaise ? share(itemsPaise, riderIncentive.bps) : 0)
  const captainPaise = isTakeaway ? 0 : deliveryPay
  const radius = radiusOf(restaurant, settings.maxRadiusKm)
  // The customer collects a takeaway, so only a delivery has to be inside a zone of the admin.
  const isServed = isTakeaway || !location || (await check(location)).isServed
  const isApplied = Boolean(couponAnswer?.discountPaise)

  const quote: Quote = {
    lines: lines.map((line) => line.sold),
    bill: priced.bill,
    distanceKm: km,
    problem:
      (isServed ? '' : 'Service is not available at this address yet. Please choose another address.') ||
      closedReason(restaurant) ||
      (!isTakeaway && km > radius ? `This restaurant delivers up to ${radius} km. This address is ${km} km away.` : ''),
    coupon: couponAnswer && { code: cart.couponCode, isApplied, message: couponAnswer.message },
  }
  return {
    quote,
    settings,
    restaurant,
    coupon: isApplied ? coupon : null,
    itemsPaise,
    /** The tip is all the driver's. The waived delivery fee is paid by the platform, not the driver. */
    riderPayPaise: captainPaise + tipPaise,
    ...priced,
  }
}

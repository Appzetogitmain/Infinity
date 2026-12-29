import type { Bill, GrocerySettings } from '@contracts/grocery'

type Point = { latitude: number; longitude: number }
const radians = (degrees: number) => (degrees * Math.PI) / 180
/** Roads are longer than a straight line. Used until core/location measures real road distance. */
const ROAD_FACTOR = 1.4

/** Estimated road distance, to 10 metres. */
export function distanceKm(a: Point, b: Point) {
  const h =
    Math.sin(radians(b.latitude - a.latitude) / 2) ** 2 +
    Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * Math.sin(radians(b.longitude - a.longitude) / 2) ** 2
  return Math.round(2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))) * ROAD_FACTOR * 100) / 100
}

export const share = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

/** Every line of the bill. Only the total is rounded to a whole rupee, so the printed lines add up. */
/** What coupons and cashback offers add to a bill. */
export type Extras = Pick<Bill, 'discountPaise' | 'couponCode' | 'cashbackPaise' | 'cashbackOfferId'>
const noExtras: Extras = { discountPaise: 0, couponCode: '', cashbackPaise: 0, cashbackOfferId: '' }

export function computeBill(settings: GrocerySettings, itemsPaise: number, savedPaise: number, km: number, extras = noExtras): Bill {
  const { basePaise, includedKm, perKmPaise, freeAbovePaise } = settings.delivery
  const fee = Math.round(basePaise + perKmPaise * Math.max(0, km - includedKm))
  const isFree = freeAbovePaise > 0 && itemsPaise >= freeAbovePaise
  const gstPaise = share(itemsPaise, settings.gstBps)
  const platformFeeGstPaise = share(settings.platformFeePaise, settings.platformFeeGstBps)
  const deliveryPaise = isFree ? 0 : fee
  const exact = itemsPaise + gstPaise + deliveryPaise + settings.platformFeePaise + platformFeeGstPaise - extras.discountPaise
  const totalPaise = Math.round(exact / 100) * 100
  return {
    itemsPaise,
    savedPaise,
    gstPaise,
    deliveryPaise,
    waivedDeliveryPaise: isFree ? fee : 0,
    platformFeePaise: settings.platformFeePaise,
    platformFeeGstPaise,
    roundOffPaise: totalPaise - exact,
    totalPaise,
    ...extras,
  }
}

/** The clock in India, as "09:30". */
export const clockInIndia = (now: Date) =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(now)

type Hours = { isAcceptingOrders: boolean; openTime: string; closeTime: string }

/** Why the store cannot take an order now. Empty when it can. */
export function closedReason({ isAcceptingOrders, openTime, closeTime }: Hours, now = new Date()) {
  if (!isAcceptingOrders) return 'This store is not taking orders right now.'
  if (!openTime || !closeTime) return ''
  const time = clockInIndia(now)
  const isOpen = openTime < closeTime ? time >= openTime && time < closeTime : time >= openTime || time < closeTime
  return isOpen ? '' : `This store is closed. It opens at ${openTime}.`
}

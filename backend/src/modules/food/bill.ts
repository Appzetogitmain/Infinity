import type { Bill } from '@contracts/food'

/** A share of an amount, rounded to the paisa. */
export const share = (paise: number, bps: number) => Math.round((paise * bps) / 10_000)

type BillInput = {
  /** Food and add-ons at menu prices, before any coupon. */
  itemsPaise: number
  /** How much of `itemsPaise` already contains GST. */
  inclusivePaise: number
  packagingPaise: number
  /** The restaurant's own prices include GST, so its packaging does too. */
  packagingIncludesGst: boolean
  couponPaise: number
  deliveryPaise: number
  waivedDeliveryPaise: number
  platformFeePaise: number
  tipPaise: number
  gstBps: number
  platformFeeGstBps: number
}

/**
 * Every line of the customer's bill, in one place.
 *
 * - Food and packaging share the food's GST rate. The platform fee has its own.
 *   Delivery and the tip are the driver's money and carry no GST.
 * - GST is worked out on the price before the coupon.
 * - GST inside an inclusive price of 200 at 5% is 200 - 200/1.05, not 200 x 5%.
 * - The total is exact, to the paisa. Orders from before 2026-12-29 were rounded to a whole rupee.
 */
export function computeBill(input: BillInput) {
  const { itemsPaise: items, packagingPaise: packaging, packagingIncludesGst, gstBps } = input
  const withoutGst = (paise: number) => Math.round((paise * 10_000) / (10_000 + gstBps))

  const coupon = Math.min(input.couponPaise, items + packaging)
  const packagingLeft = packaging - Math.max(0, coupon - items)

  // The coupon is spread over inclusive and exclusive food by value.
  const inclusive = Math.min(input.inclusivePaise, items)
  const exclusive = items - inclusive
  const onFood = Math.min(coupon, items)
  const onInclusive = items ? Math.min(inclusive, Math.round((coupon * inclusive) / items)) : 0
  const inclusiveLeft = inclusive - onInclusive
  const exclusiveLeft = exclusive - Math.min(exclusive, Math.max(0, onFood - onInclusive))

  // Never more tax than what is left to pay for the line.
  const gstInItems = Math.min(inclusive - withoutGst(inclusive), inclusiveLeft)
  const gstInPackaging = packagingIncludesGst ? Math.min(packaging - withoutGst(packaging), packagingLeft) : 0
  const gstOnItems = share(exclusive, gstBps)
  const gstOnPackaging = packagingIncludesGst ? 0 : share(packaging, gstBps)
  const gstPaise = packagingIncludesGst
    ? gstInItems + gstInPackaging + gstOnItems
    : gstInItems + share(exclusive + packaging, gstBps)

  const netItems = withoutGst(inclusive) + exclusive
  const netPackaging = packagingIncludesGst ? withoutGst(packaging) : packaging
  const chargedNet = inclusiveLeft - gstInItems + exclusiveLeft + packagingLeft - gstInPackaging

  const platformFeeGstPaise = share(input.platformFeePaise, input.platformFeeGstBps)
  const totalPaise =
    chargedNet + gstPaise + input.deliveryPaise + input.platformFeePaise + platformFeeGstPaise + input.tipPaise

  const bill: Bill = {
    itemsPaise: netItems,
    packagingPaise: netPackaging,
    discountPaise: netItems + netPackaging - chargedNet,
    gstPaise,
    deliveryPaise: input.deliveryPaise,
    waivedDeliveryPaise: input.waivedDeliveryPaise,
    platformFeePaise: input.platformFeePaise,
    platformFeeGstPaise,
    tipPaise: input.tipPaise,
    roundOffPaise: 0,
    totalPaise,
  }
  return {
    bill,
    /** Commission is charged on this: the food without its GST, before the coupon. */
    commissionBasePaise: netItems,
    /** What the food is worth to the restaurant, with its GST. */
    foodValuePaise: items + gstOnItems,
    packagingValuePaise: packaging + gstOnPackaging,
  }
}

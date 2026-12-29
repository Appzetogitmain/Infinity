import type { DayRange, SalesSums, StoreSales, TaxLine } from '@contracts/grocery/reports'

/** The sums behind the admin's reports. Nothing here reads the database, so it is tested without one. */

const DAY = 24 * 60 * 60_000
/** India has no summer time, so its day always starts 5:30 before the same day in UTC. */
const startOfDay = (day: string) => new Date(`${day}T00:00:00+05:30`)

/** The moments two days in India lie between: from the start of `from` to the end of `to`. */
export function dayRange({ from, to }: DayRange): { gte?: Date; lt?: Date } {
  return {
    ...(from ? { gte: startOfDay(from) } : {}),
    ...(to ? { lt: new Date(startOfDay(to).getTime() + DAY) } : {}),
  }
}

/** 1 to 5 with one decimal, as the customer sees it. 0: not rated yet. */
export const averageRating = (ratingSum: number, ratingCount: number) =>
  ratingCount ? Math.round((ratingSum / ratingCount) * 10) / 10 : 0

const nothing: SalesSums = {
  orders: 0,
  units: 0,
  itemsPaise: 0,
  gstPaise: 0,
  deliveryPaise: 0,
  waivedDeliveryPaise: 0,
  platformFeePaise: 0,
  platformFeeGstPaise: 0,
  roundOffPaise: 0,
  discountPaise: 0,
  totalPaise: 0,
  commissionPaise: 0,
}
const keys = Object.keys(nothing) as (keyof SalesSums)[]

/** All stores together. */
export function totals(stores: SalesSums[]): SalesSums {
  const sum = { ...nothing }
  for (const store of stores) for (const key of keys) sum[key] += store[key]
  return sum
}

/** What was charged for each thing, and the GST collected on it. No GST is charged on the delivery fee. */
export const taxSplit = (sums: SalesSums): TaxLine[] => [
  { source: 'products', incomePaise: sums.itemsPaise, taxPaise: sums.gstPaise },
  { source: 'delivery', incomePaise: sums.deliveryPaise, taxPaise: 0 },
  { source: 'platform_fee', incomePaise: sums.platformFeePaise, taxPaise: sums.platformFeeGstPaise },
]

type Counted = SalesSums & Pick<StoreSales, 'id' | 'name' | 'ratingCount'> & { ratingSum: number }

/** One store's row of the report, from what the database counted. */
export const toStoreSales = ({ ratingSum, ...row }: Counted): StoreSales => ({
  ...row,
  rating: averageRating(ratingSum, row.ratingCount),
})

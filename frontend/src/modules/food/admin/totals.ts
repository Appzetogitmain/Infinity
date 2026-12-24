import type { FoodReport } from '@shared/contracts/food'

type Shop = FoodReport['restaurants'][number]
const empty: Omit<Shop, 'id' | 'name'> = {
  orders: 0,
  dishes: 0,
  itemsPaise: 0,
  packagingPaise: 0,
  discountPaise: 0,
  gstPaise: 0,
  deliveryPaise: 0,
  waivedDeliveryPaise: 0,
  platformFeePaise: 0,
  platformFeeGstPaise: 0,
  totalPaise: 0,
  restaurantPaise: 0,
  commissionPaise: 0,
  platformPaise: 0,
}

/** All restaurants together. */
export function totals({ restaurants }: FoodReport) {
  const sum = { ...empty }
  for (const shop of restaurants) for (const key of Object.keys(sum) as (keyof typeof sum)[]) sum[key] += shop[key]
  return sum
}

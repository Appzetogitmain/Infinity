import type { BillLineDto, BookingQuote, PetDto, Place, ServicePrice } from '@contracts/pet-care'

type Animal = Pick<PetDto, 'species' | 'size'>
type Priced = { name: string; prices: readonly ServicePrice[] }

/** The price for this size, or else the one for every size. */
export const priceFor = (prices: readonly ServicePrice[], { species, size }: Animal) =>
  prices.find((price) => price.species === species && price.size === size) ??
  prices.find((price) => price.species === species && price.size === 'any')

/** The cheapest price for an animal, or for any when none is asked for. Null: nothing for it. */
export function cheapest(prices: readonly ServicePrice[], species?: string) {
  const fitting = prices.filter((price) => !species || price.species === species).map(({ pricePaise }) => pricePaise)
  return fitting.length ? Math.min(...fitting) : null
}

type Asked = { service: Priced; addOns: readonly Priced[]; pet: Animal; place: Place; homeFeePaise: number; visitFeePaise: number; freeCancelHours: number }
type Line = Pick<BillLineDto, 'kind' | 'name' | 'amountPaise'>

/** The bill and the time for one pet. Null when one of the services is not done for such an animal. */
export function quoteFor({ service, addOns, pet, place, homeFeePaise, visitFeePaise, freeCancelHours }: Asked): BookingQuote | null {
  const lines: Line[] = []
  let minutes = 0
  for (const [index, { name, prices }] of [service, ...addOns].entries()) {
    const price = priceFor(prices, pet)
    if (!price) return null
    lines.push({ kind: index ? 'add_on' : 'service', name, amountPaise: price.pricePaise })
    minutes += price.minutes
  }
  if (place !== 'center' && homeFeePaise) lines.push({ kind: 'home_fee', name: 'Visit at your address', amountPaise: homeFeePaise })
  return { lines, minutes, totalPaise: lines.reduce((sum, { amountPaise }) => sum + amountPaise, 0), visitFeePaise, freeCancelHours }
}

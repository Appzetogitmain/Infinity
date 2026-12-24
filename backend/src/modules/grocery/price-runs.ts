/** The sums of a price adjustment. Nothing here reads the database, so it is tested without one. */

/** All adjustments of one product together stay between -90% and +300%. */
export const MIN_NET_BPS = -9000
export const MAX_NET_BPS = 30_000
/** The highest price the catalogue takes. */
const MAX_PRICE = 10_000_000

export type PricedPack = { id: string; pricePaise: number; mrpPaise: number }

/** Paise after a change of `bps`, rounded to the nearest one. Worked out with whole numbers. */
export const scaled = (paise: number, bps: number) => Math.floor((paise * (10_000 + bps) + 5000) / 10_000)

/** Two changes after each other as one: +10% and then -10% is -1%. */
export const netOf = (before: number, bps: number) => Math.round(((10_000 + before) * (10_000 + bps)) / 10_000) - 10_000

/**
 * The new prices of one product, or null when it is left alone. The price and the MRP of every pack move together,
 * so what is 20% below the MRP stays 20% below it.
 */
export function adjusted(product: { priceAdjustBps: number; packs: PricedPack[] }, bps: number) {
  const net = netOf(product.priceAdjustBps, bps)
  if (!product.packs.length || net < MIN_NET_BPS || net > MAX_NET_BPS) return null
  const packs = product.packs.map(({ id, pricePaise, mrpPaise }) => ({
    id,
    pricePaise: scaled(pricePaise, bps),
    mrpPaise: scaled(mrpPaise, bps),
  }))
  const isFine = packs.every((pack) => pack.pricePaise >= 1 && pack.pricePaise <= MAX_PRICE && pack.mrpPaise <= MAX_PRICE)
  return isFine ? { net, packs } : null
}

export type RunLine = {
  packId: string
  productId: string
  pricePaise: number
  mrpPaise: number
  adjustBps: number
  afterPricePaise: number
  afterMrpPaise: number
}

/**
 * Which packs an undo may put back. A product with a pack whose price was changed or that was removed since the run
 * stays as it is, with all its packs.
 */
export function revertible(lines: RunLine[], now: Map<string, { pricePaise: number; mrpPaise: number }>) {
  const touched = new Set(
    lines
      .filter((line) => {
        const pack = now.get(line.packId)
        return pack?.pricePaise !== line.afterPricePaise || pack.mrpPaise !== line.afterMrpPaise
      })
      .map((line) => line.productId)
  )
  return { back: lines.filter((line) => !touched.has(line.productId)), kept: touched.size }
}

/** The adjustment most products of a store are on, for the list of stores with changed prices. */
export function standingOf(groups: { bps: number; products: number }[]) {
  const [top] = groups.filter(({ bps }) => bps !== 0).sort((a, b) => b.products - a.products)
  if (!top) return null
  return { netBps: top.bps, products: top.products, total: groups.reduce((sum, g) => sum + g.products, 0), isMixed: groups.length > 1 }
}

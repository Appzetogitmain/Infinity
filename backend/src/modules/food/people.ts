import { addressSchema, type Address } from '@contracts/addresses'
import { starLevels, type ReviewSummary } from '@contracts/food/people'

/** The sums of the people pages. Nothing here reads the database. */

const share = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0)

/** How the reviews are spread over the stars. */
export function reviewSummary(groups: { rating: number; count: number }[]): ReviewSummary {
  const at = (stars: number) => groups.find((group) => group.rating === stars)?.count ?? 0
  const total = starLevels.reduce((sum, stars) => sum + at(stars), 0)
  const stars = starLevels.reduce((sum, level) => sum + level * at(level), 0)
  return {
    total,
    average: total ? Math.round((stars / total) * 10) / 10 : null,
    happyPercent: share(at(5) + at(4), total),
    unhappy: at(1) + at(2),
    levels: starLevels.map((level) => ({ stars: level, count: at(level), percent: share(at(level), total) })),
  }
}

const sameText = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()

/** The different places in a list of orders, in the order given. One that cannot be read is left out. */
export function placesOf(stored: unknown[], most = 5): Address[] {
  const places = new Map<string, Address>()
  for (const value of stored) {
    const address = addressSchema.safeParse(value).data
    if (!address) continue
    const key = `${sameText(address.line)}|${address.pincode}`
    if (!places.has(key)) places.set(key, address)
  }
  return [...places.values()].slice(0, most)
}

/** Search words for LIKE: % and _ are looked for as they are. */
export const likeText = (search: string) => `%${search.replace(/[\\%_]/g, '\\$&')}%`

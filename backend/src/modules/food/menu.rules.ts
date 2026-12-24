/** Rules of dishes that need no database. */

type Priced = { pricePaise: number; variants: { pricePaise: number }[] }

/** What the 99 Store judges a dish on: with sizes, the cheapest one. */
export const shelfPrice = ({ pricePaise, variants }: Priced) =>
  variants.length ? Math.min(...variants.map((size) => size.pricePaise)) : pricePaise

/** Two sizes with one name cannot be told apart on a bill. */
export function sizesProblem(variants: { name: string }[]) {
  const names = variants.map((size) => size.name.toLowerCase())
  return new Set(names).size === names.length ? undefined : 'Every size needs its own name.'
}

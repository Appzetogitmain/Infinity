import type { Species } from '@contracts/pet-care'
import { kindOfCategory, type Allergen, type LifeStage, type ProductCategory, type ProductWarning, type ReturnReason, type VariantInput } from '@contracts/pet-care/shop'
import { addDays } from './days'

/** The sums and checks of the pet shop, without the database. */

/* ---------- Allergies ---------- */

const words: Record<Allergen, string[]> = {
  chicken: ['chicken', 'hen', 'broiler', 'poultry'], beef: ['beef', 'veal', 'bovine', 'cattle'], lamb: ['lamb', 'mutton', 'sheep'],
  fish: ['fish', 'whitefish', 'seafood', 'salmon', 'tuna', 'sardine', 'mackerel', 'cod', 'anchovy', 'trout', 'herring'], egg: ['egg'],
  dairy: ['dairy', 'milk', 'cheese', 'whey', 'casein', 'lactose', 'yogurt', 'yoghurt', 'curd', 'paneer', 'butter', 'ghee', 'cream'],
  wheat: ['wheat', 'gluten', 'semolina', 'atta', 'maida', 'suji'], corn: ['corn', 'maize', 'cornflour', 'cornmeal', 'cornstarch'], soy: ['soy', 'soya', 'soybean', 'soyabean', 'tofu'],
}
const meanings = new Map<string, string[]>()
for (const [allergen, list] of Object.entries(words)) for (const word of list) meanings.set(word, [allergen])
// One kind of fish is that fish and any fish. Poultry is each bird.
for (const word of words.fish) if (!['fish', 'whitefish', 'seafood'].includes(word)) meanings.set(word, ['fish', word])
meanings.set('poultry', ['chicken', 'turkey', 'duck'])

/** Words of a note or of a pack that name no ingredient. */
const empty = new Set((
  'acid added after allergen allergic allergy also animal and any are ate avoid bad because been brown but can cat caused causes contain contains cooked day derivative diarrhoea did doctor dog dried ' +
  'dry each ear eat eating every extract eye fat fibre fiber flavor flavour flour food for fresh from fur gave get give given gravy green ground had has have her him his hot hour ingredient ingredients itch itches itching itchy ' +
  'kitten large last less level like may meal meat medium mild milled mineral minimum mixed more moisture month natural never not oil only other our paw per percent pet plus powder preservative product protein puppy rash raw ' +
  'reaction red refined salt sauce seed serious severe she skin small some source starch stomach strong such supplement than that the them then this treat used very vet vitamin vomit vomiting was water week were when white whole wild with without year yellow you'
).split(' '))
const single = (word: string) =>
  word.endsWith('ies') && word.length > 4 ? `${word.slice(0, -3)}y` : word.endsWith('oes') ? word.slice(0, -2) : /[^s]s$/.test(word) && word.length > 3 ? word.slice(0, -1) : word

/** What a text names, in one word for each: "Poultry, maize" → chicken, turkey, duck, corn. */
export function termsOf(text: string) {
  // "Corn gluten" is not wheat, and "chicken-free" has no chicken.
  const plain = text.toLowerCase().replace(/\b(corn|maize|rice) gluten\b/g, '$1').replace(/\b[a-z]+[- ]free\b/g, ' ')
  const found = (plain.match(/\p{L}{3,}/gu) ?? []).map(single)
  return new Set(found.flatMap((word) => meanings.get(word) ?? (empty.has(word) ? [] : [word])))
}
/** What the pet is allergic to and the food has in it. */
export function allergyMatch(allergies: string, food: { allergens: readonly string[]; ingredients: string }) {
  const inside = new Set([...food.allergens, ...termsOf(food.ingredients)])
  return [...termsOf(allergies)].filter((term) => inside.has(term))
}

/* ---------- Sizes ---------- */

export type Ranges = Pick<VariantInput, 'neckMm' | 'petGrams' | 'lengthCm'>
export type Measures = { name: string; neckMm: number | null; lengthCm: number | null; weightGrams: number | null }
const measureOf = { neckMm: 'neckMm', lengthCm: 'lengthCm', petGrams: 'weightGrams' } as const
const isIn = (value: number, range: { min: number; max: number }) => value >= range.min && value <= range.max

/** False when a known value of the pet is outside a range of the size. */
export const fitsPet = (size: Ranges, pet: Measures) =>
  (['neckMm', 'petGrams', 'lengthCm'] as const).every((key) => {
    const value = pet[measureOf[key]]
    return !size[key] || value === null || isIn(value, size[key])
  })

const shown = {
  neckMm: { missing: 'neck', word: 'neck', unit: 'cm', by: 10 }, lengthCm: { missing: 'length', word: 'length', unit: 'cm', by: 1 }, petGrams: { missing: 'weight', word: 'weight', unit: 'kg', by: 1000 },
} as const
/** The tightest size that holds the latest value of the pet. A collar goes by the neck, a bed by the length, everything else by the weight. */
export function suggestSize<T extends Ranges & { id: string; isThere: boolean }>(category: ProductCategory, sizes: readonly T[], pet: Measures) {
  const key = category === 'collar' ? 'neckMm' : category === 'bed' ? 'lengthCm' : 'petGrams'
  const { missing, word, unit, by } = shown[key]
  const known = sizes.filter((size) => size[key])
  const value = pet[measureOf[key]]
  if (!known.length) return { suggestion: null, missing: null }
  if (value === null) return { suggestion: null, missing }
  const width = (size: T) => size[key]!.max - size[key]!.min
  const [best] = known.filter((size) => fitsPet(size, pet)).sort((a, b) => width(a) - width(b) || Number(b.isThere) - Number(a.isThere))
  if (!best) return { suggestion: null, missing: null }
  const { min, max } = best[key]!
  return { suggestion: { variantId: best.id, why: `The ${word} of ${pet.name} is ${value / by} ${unit}. This size is for ${min / by} to ${max / by} ${unit}.` }, missing: null }
}

/* ---------- The pet and the product ---------- */

/** Animals that swallow small parts, whatever their size. */
const tiny: readonly string[] = ['rabbit', 'guinea_pig', 'hamster', 'bird'] satisfies Species[]
export type PetFacts = Measures & { species: string; size: string; birthDate: string | null; allergies: string }

const YOUNG_DAYS = 365
const SENIOR_DAYS = 7 * 365
/** Only dogs and cats are sorted by age. Null: not known. */
export function stageOf({ species, birthDate }: Pick<PetFacts, 'species' | 'birthDate'>, day: string): LifeStage | null {
  if (!birthDate || !['dog', 'cat'].includes(species)) return null
  return birthDate > addDays(day, -YOUNG_DAYS) ? 'young' : birthDate > addDays(day, -SENIOR_DAYS) ? 'adult' : 'senior'
}
export function isFor(product: { species: readonly string[]; sizes: readonly string[]; stages: readonly string[] }, pet: PetFacts, day: string) {
  const stage = stageOf(pet, day)
  // An old pet also eats what is for adults.
  const isAge = !product.stages.length || !stage || product.stages.includes(stage) || (stage === 'senior' && product.stages.includes('adult'))
  return product.species.includes(pet.species) && (!product.sizes.length || product.sizes.includes(pet.size)) && isAge
}

const list = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''))
const inWords = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })

type Watched = { category: string; allergens: readonly string[]; ingredients: string; hasSmallParts: boolean }
/** Without a pet only what is true for every buyer. `sizes`: the variants that are looked at. `expiresOn`: the first day a pack of them ends. */
export function warningsFor(product: Watched, sizes: readonly Ranges[], pet: PetFacts | null, expiresOn: string | null, soonDay: string): ProductWarning[] {
  const allergies = pet ? allergyMatch(pet.allergies, product) : []
  const all: (ProductWarning | false)[] = [
    pet !== null && allergies.length > 0 && { kind: 'allergy', text: `${pet.name} is allergic to ${list(allergies)}, and this has it inside.` },
    pet !== null && product.hasSmallParts && (pet.size === 'small' || tiny.includes(pet.species)) && { kind: 'choking', text: `This has small parts. ${pet.name} is small and could choke on them.` },
    product.category === 'prescription' && { kind: 'prescription', text: 'This is a prescription diet. You need a note from your vet to buy it.' },
    expiresOn !== null && expiresOn < soonDay && { kind: 'expires_soon', text: `The date on the pack is ${inWords(expiresOn)}.` },
    pet !== null && sizes.length > 0 && !sizes.some((size) => fitsPet(size, pet)) && { kind: 'size', text: sizes.length > 1 ? `No size of this fits ${pet.name}.` : `This size does not fit ${pet.name}.` },
  ]
  return all.filter((one) => one !== false)
}

/* ---------- Price and stock ---------- */

export const perKg = (pricePaise: number, netGrams: number | null) => (netGrams ? Math.round((pricePaise * 1000) / netGrams) : null)
export const deliveryFor = (terms: { deliveryPaise: number; freeFromPaise: number } | null, itemsPaise: number) =>
  !terms || (terms.freeFromPaise > 0 && itemsPaise >= terms.freeFromPaise) ? 0 : terms.deliveryPaise

type Batch = { stock: number; isStopped: boolean; expiresOn: Date | null; createdAt: Date }
/** The batches that are sold, the one that ends first in front. `firstDay`: food must last at least until then. */
export const sellable = <T extends Batch>(batches: readonly T[], isFood: boolean, firstDay: string) =>
  batches
    .filter(({ stock, isStopped, expiresOn }) => stock > 0 && !isStopped && (!isFood || (expiresOn !== null && expiresOn.getTime() >= Date.parse(`${firstDay}T00:00:00Z`))))
    .sort((a, b) => (a.expiresOn?.getTime() ?? 0) - (b.expiresOn?.getTime() ?? 0) || a.createdAt.getTime() - b.createdAt.getTime())

/** Takes pieces from the batches in their order. Null: there are not enough. */
export function takeFrom<T extends { stock: number }>(batches: readonly T[], quantity: number) {
  const taken: { batch: T; quantity: number }[] = []
  let left = quantity
  for (const batch of batches) {
    const count = Math.min(left, batch.stock)
    if (count > 0) taken.push({ batch, quantity: count })
    left -= count
  }
  return left > 0 ? null : taken
}

/* ---------- Returns ---------- */

/** The seller or the carrier did something wrong. */
export const isFault = (reason: ReturnReason | string) => reason === 'damaged' || reason === 'wrong_item'
/** Delivery goes back only when it was not the choice of the owner. */
export const returnRefund = (line: { pricePaise: number }, quantity: number, reason: string, deliveryPaise: number) =>
  line.pricePaise * quantity + (isFault(reason) ? deliveryPaise : 0)
/** Food is never sold a second time, and neither is a damaged thing. */
export const isSoldAgain = (category: string, reason: string) => kindOfCategory(category as ProductCategory) === 'accessory' && reason !== 'damaged'

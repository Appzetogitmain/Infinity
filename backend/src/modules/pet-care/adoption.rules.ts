import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { AdoptionAnimal, AgeGroup, BrowseAdoption, ListingMark } from '@contracts/pet-care/adoption'
import { placeOf } from '@/core/media/files'

/** What our team should look at in a listing, and the words both sides agree on. */

/** One look for every way of writing: full-width letters, hidden characters, Hindi digits and capitals. */
const plain = (text: string) =>
  text.normalize('NFKC').replace(/\p{Cf}/gu, '').replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x966)).toLowerCase()
/** Whole words only, also in Hindi letters, which `\b` does not know. */
const words = (list: string) => new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])(?:${list})(?![\\p{L}\\p{M}\\p{N}])`, 'gu')

const priceWords = [
  /₹\s*[\d,.]*/gu,
  words('rs|inr|rupees?|rupaye|rupay|rupaya|paisa|paise|price|prices|priced|cost|costs|fees?|charges?|payment|lakhs?'),
  /(?<![\p{L}\p{M}])rs\.?\s*\d[\d,.]*/gu,
  /r\s?\.\s?s\s?\.?\s*\d[\d,.]*/gu,
  // "5k", "4.5 k" and "5,000/-". A weight in kg and a way in km are no price.
  /\d[\d,.]*\s*k(?![\p{L}\p{M}])/gu,
  /\d[\d,.]*\s*\/-/gu,
  /\d[\d,.]*\s*(?:hazaa?r|thousand|हज़ार|हजार|लाख)/gu,
  // Four digits or more that are not a year.
  /(?<![\d,.])(?!(?:19|20)\d\d(?!\d))[1-9][\d,]{3,}(?!\d)/gu,
  /रु(?:पये|पए|पया|पयों|\.)|रूपये|रूपए|(?<![\p{L}\p{M}])रु(?![\p{L}\p{M}])|कीमत|क़ीमत|(?<![\p{L}\p{M}])दाम(?![\p{L}\p{M}])|पैसे|पैसा/gu,
]
const saleWords = [
  words('sale|sales|sell|sells|selling|sold|seller|buy|buyer|buyers|buying|purchase|breeder|breeding|stud|discount|offer price|negotiable|bechna|bikau|bikri|kharid|kharidna'),
  /बेच|बिक्री|बिकाऊ|खरीद|ख़रीद/gu,
]
/** Animals of the Indian Wildlife Protection Act that people try to give away. "Tortoiseshell" is a colour of cats. */
const wildWords = [
  words(
    'parrots?|parakeets?|rose[- ]?ringed|tortoises?(?![- ]?shell)|turtles?|terrapins?|owls?|owlets?|monkeys?|macaques?|langurs?|squirrels?|snakes?|pythons?|cobras?|mynahs?|mynas?|mainas?|peafowls?|peacocks?|peahens?|mongooses?|munias?|bulbuls?|eagles?|falcons?|vultures?|pangolins?|civets?|jackals?|porcupines?|leopard cats?|monitor lizards?|crocodiles?|gharials?|chitals?|chinkaras?|blackbucks?|star tortoises?|slow loris|loris|tota|ullu|bandar|saanp|kachua|kachhua|gilahri|nevla'
  ),
  /तोता|तोते|उल्लू|बंदर|बन्दर|साँप|सांप|कछुआ|कछुए|गिलहरी|मैना|(?<![\p{L}\p{M}])मोर(?![\p{L}\p{M}])|नेवला/gu,
]
const find = (text: string, patterns: readonly RegExp[]) => {
  const clean = plain(text)
  return [...new Set(patterns.flatMap((pattern) => clean.match(pattern) ?? []).map((one) => one.trim()).filter(Boolean))].slice(0, 10)
}

/** The protected wild animal this text names, or ''. */
export const wildIn = (text: string) => find(text, wildWords)[0] ?? ''

/** A mark is a reason to look, never a refusal by itself. */
export function marksOf(animal: AdoptionAnimal): ListingMark[] {
  const { name, breed, illnesses, specialNeeds, behaviourNote, homeNote, story, process, area, feePaise, feeWhy, vaccinations } = animal
  const all = [name, breed, illnesses, specialNeeds, behaviourNote, homeNote, story, process, area, ...vaccinations.map(({ title }) => title)].join('\n')
  const mark = (kind: ListingMark['kind'], found: string[]): ListingMark[] => (found.length ? [{ kind, found: found.join(', ') }] : [])
  return [
    ...mark('price', find(all, priceWords)),
    // The reason for a fee may name an amount, but never a sale.
    ...mark('sale', find(`${all}\n${feeWhy}`, saleWords)),
    ...mark('wild', find(all, wildWords)),
    ...mark('fee', feePaise ? [feeWhy] : []),
  ]
}

const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')
/** The same photo has the same hash in every folder. The path, made from the bytes too, stands in for a file that is gone. */
export async function hashOfPhoto(path: string) {
  const place = placeOf(path)
  return sha256((place && (await readFile(place).catch(() => undefined))) || path)
}

/* ---------- Ages ---------- */

const monthsBetween = (from: string, to: string) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))
export function ageGroupOf(birthMonth: string, today: string): AgeGroup {
  const months = monthsBetween(birthMonth, today)
  return months < 12 ? 'baby' : months < 36 ? 'young' : months < 96 ? 'adult' : 'senior'
}
/** Whole years. Someone born on 29 February is a year older on 1 March. */
export const yearsOld = (birthDate: string, today: string) =>
  Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4)) - (today.slice(5) < birthDate.slice(5) ? 1 : 0)
/** The same day some months later, or the last day of a shorter month. */
export function addMonths(day: string, months: number) {
  const [year = 0, month = 0, date = 0] = day.split('-').map(Number)
  const last = new Date(Date.UTC(year, month + months, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + months, Math.min(date, last))).toISOString().slice(0, 10)
}

/** "yes" is needed: what the shelter does not know is not promised. */
export function fits(animal: AdoptionAnimal, shelter: { name: string; area: string; city: string }, query: BrowseAdoption, today: string) {
  if (query.age && ageGroupOf(animal.birthMonth, today) !== query.age) return false
  if (query.home === 'flat' && !animal.flatIsFine) return false
  if (query.children && animal.goodWithChildren !== 'yes') return false
  if (query.dogs && animal.goodWithDogs !== 'yes') return false
  if (query.cats && animal.goodWithCats !== 'yes') return false
  const looked = [animal.name, animal.breed, animal.species, animal.area, shelter.name, shelter.area, shelter.city].join(' ').toLowerCase()
  return query.search.toLowerCase().split(/\s+/).every((word) => looked.includes(word))
}

/* ---------- The agreement ---------- */

type Agreement = { animal: AdoptionAnimal; shelter: string; adopter: string; own: string; day: string }
export function agreementText({ animal, shelter, adopter, own, day }: Agreement) {
  const { name, feePaise, feeWhy } = animal
  const fee = feePaise
    ? `The only money the shelter may ask for is the fee of ₹${feePaise % 100 ? (feePaise / 100).toFixed(2) : feePaise / 100} for: ${feeWhy}`
    : `Nobody pays or asks for money for ${name}.`
  return [
    `Adoption agreement of ${day} between ${shelter} and ${adopter} about ${name}.`,
    own,
    `1. If ${name} cannot stay, for any reason, ${name} goes back to ${shelter} first, and to nobody else.`,
    `2. ${name} is never sold, given away for money or used for breeding. ${fee}`,
    `3. The shelter may visit ${name}, and the adopter sends photos 1 and 3 months after the handover.`,
    `4. The adopter takes care of ${name}: food, a safe home, vaccinations, and a vet when ${name} is ill.`,
  ].join('\n\n')
}

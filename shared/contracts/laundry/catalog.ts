/**
 * The 16 services of Laundry & Lifestyle (M12) and how a price is made. No server and no screen here, so the apps show
 * the same sum as the server. Money is whole paise. A quantity is in thousandths of its unit: 6400 is 6.4 kg (or 6,400 g),
 * 3000 is 3 shirts, 48000 is 48 square feet.
 */

export const serviceIds = [
  'pickup_delivery', 'dry_cleaning', 'steam_ironing', 'wash_fold', 'shoe_cleaning', 'bag_cleaning', 'carpet_cleaning', 'sofa_cleaning',
  'curtain_cleaning', 'premium_care', 'wedding_dress', 'alterations', 'tailoring', 'home_organisation', 'concierge', 'subscription',
] as const
export type ServiceId = (typeof serviceIds)[number]

export const units = ['kg', 'bag', 'piece', 'pair', 'sqft', 'seat', 'panel', 'hour', 'package', 'quote'] as const
export type Unit = (typeof units)[number]
export const unitNames: Record<Unit, string> = {
  kg: 'kg', bag: 'bag', piece: 'piece', pair: 'pair', sqft: 'sq. ft.', seat: 'seat', panel: 'panel', hour: 'hour', package: 'package', quote: 'after inspection',
}
/** Only these are sold in parts. Nobody hands in half a shirt. */
export const isMeasured = (unit: Unit) => unit === 'kg' || unit === 'sqft' || unit === 'hour'

/** Where the work is done: things are collected, or someone comes to the customer. */
export const places = ['shop', 'home'] as const
export type Place = (typeof places)[number]

export const itemStages = [
  'waiting', 'sorting', 'washing', 'dry_cleaning', 'cleaning', 'drying', 'ironing', 'folding', 'cutting', 'stitching', 'fitting', 'working', 'quality_check', 'packed',
] as const
export type ItemStage = (typeof itemStages)[number]
export const stageNames: Record<ItemStage, string> = {
  waiting: 'Waiting', sorting: 'Sorting', washing: 'Washing', dry_cleaning: 'Dry cleaning', cleaning: 'Cleaning', drying: 'Drying', ironing: 'Ironing',
  folding: 'Folding', cutting: 'Cutting', stitching: 'Stitching', fitting: 'Fitting', working: 'Work in progress', quality_check: 'Quality check', packed: 'Packed',
}

type Service = {
  name: string
  text: string
  /** The first one is the usual place. Empty: it is not booked by itself. */
  places: readonly Place[]
  units: readonly Unit[]
  /** The work between the approval and the quality check. */
  work: readonly ItemStage[]
  /** Every piece gets its own tag. Otherwise the bag is enough. */
  isTagged: boolean
}

export const services: Record<ServiceId, Service> = {
  pickup_delivery: { name: 'Laundry Pickup & Delivery', text: 'Collected from your door and brought back', places: [], units: [], work: [], isTagged: false },
  dry_cleaning: { name: 'Dry Cleaning', text: 'Suits, sarees and delicate wear, by piece', places: ['shop'], units: ['piece'], work: ['dry_cleaning', 'ironing'], isTagged: true },
  steam_ironing: { name: 'Steam Ironing', text: 'Crisp clothes, folded or on a hanger', places: ['shop'], units: ['piece', 'kg'], work: ['ironing'], isTagged: false },
  wash_fold: { name: 'Washing & Folding', text: 'Everyday clothes by weight, by bag or by piece', places: ['shop'], units: ['kg', 'bag', 'piece'], work: ['sorting', 'washing', 'drying', 'folding'], isTagged: false },
  shoe_cleaning: { name: 'Shoe Cleaning', text: 'Sneakers, leather and suede, by pair', places: ['shop'], units: ['pair'], work: ['cleaning', 'drying'], isTagged: true },
  bag_cleaning: { name: 'Bag Cleaning', text: 'Handbags, backpacks and trolleys', places: ['shop'], units: ['piece'], work: ['cleaning', 'drying'], isTagged: true },
  carpet_cleaning: { name: 'Carpet Cleaning', text: 'Rugs and carpets, at home or in the shop', places: ['home', 'shop'], units: ['sqft', 'piece'], work: ['cleaning', 'drying'], isTagged: true },
  sofa_cleaning: { name: 'Sofa Cleaning', text: 'A professional cleans it at your home', places: ['home'], units: ['seat', 'piece'], work: ['working'], isTagged: false },
  curtain_cleaning: { name: 'Curtain Cleaning', text: 'By panel or by area', places: ['shop', 'home'], units: ['panel', 'sqft'], work: ['washing', 'drying', 'ironing'], isTagged: true },
  premium_care: { name: 'Premium Garment Care', text: 'Photos, a tag and a care check for each piece', places: ['shop'], units: ['piece', 'kg', 'quote'], work: ['cleaning', 'drying', 'ironing'], isTagged: true },
  wedding_dress: { name: 'Wedding Dress Cleaning', text: 'A price after we have seen it', places: ['shop'], units: ['quote', 'piece'], work: ['dry_cleaning', 'ironing'], isTagged: true },
  alterations: { name: 'Alteration Services', text: 'Length, waist, zip, buttons and fitting', places: ['shop', 'home'], units: ['piece', 'quote'], work: ['stitching', 'fitting'], isTagged: true },
  tailoring: { name: 'Tailoring', text: 'Stitched for you, with a fitting', places: ['shop', 'home'], units: ['piece', 'quote'], work: ['cutting', 'stitching', 'fitting'], isTagged: true },
  home_organisation: { name: 'Home Organisation', text: 'Wardrobes and rooms put in order', places: ['home'], units: ['hour', 'package'], work: ['working'], isTagged: false },
  concierge: { name: 'Lifestyle Concierge', text: 'Errands with a spending limit you set', places: ['home'], units: ['hour', 'package', 'quote'], work: ['working'], isTagged: false },
  subscription: { name: 'Subscription Laundry', text: 'A monthly plan with weight and pickups', places: [], units: [], work: [], isTagged: false },
}
/** What can be put in a cart. Pickup comes with the order, and a plan pays for it. */
export const bookableIds = serviceIds.filter((id) => services[id].places.length > 0)

/** Every stage of a piece, in order. */
export const stagesOf = (service: ServiceId): ItemStage[] => ['waiting', ...services[service].work, 'quality_check', 'packed']
export const nextStage = (service: ServiceId, stage: ItemStage): ItemStage | undefined => {
  const stages = stagesOf(service)
  const at = stages.indexOf(stage)
  return at < 0 ? undefined : stages[at + 1]
}

export const garmentGroups = ['men', 'women', 'children', 'ethnic', 'winter', 'household', 'bedding', 'footwear', 'accessories', 'premium', 'any'] as const
export type GarmentGroup = (typeof garmentGroups)[number]

export const preferenceIds = [
  'separate_colours', 'gentle_wash', 'cold_wash', 'fragrance_free', 'conditioner', 'no_conditioner', 'stain_treatment', 'fold', 'hanger', 'separate_packing',
] as const
export type PreferenceId = (typeof preferenceIds)[number]
export const preferenceNames: Record<PreferenceId, string> = {
  separate_colours: 'Whites and colours apart', gentle_wash: 'Gentle wash', cold_wash: 'Cold wash', fragrance_free: 'Fragrance-free detergent', conditioner: 'With conditioner',
  no_conditioner: 'No conditioner', stain_treatment: 'Treat stains', fold: 'Folded', hanger: 'On hangers', separate_packing: 'Packed separately',
}
const opposites: readonly (readonly [PreferenceId, PreferenceId])[] = [['conditioner', 'no_conditioner'], ['fold', 'hanger']]
/** Two wishes that cannot both be done, or undefined. */
export const conflictIn = (chosen: readonly PreferenceId[]) => opposites.find((pair) => pair.every((id) => chosen.includes(id)))

/* ---------- Prices ---------- */

export type Rate = {
  unit: Unit
  pricePaise: number
  /** The price when it is express. 0: the surcharge of the shop is used. Never both. */
  expressPaise: number
  /** The least that is charged, in thousandths. 0: no minimum. */
  minimum: number
}

/** What is charged for: the minimum when less is handed in. */
export const chargedQuantity = ({ minimum }: Pick<Rate, 'minimum'>, quantity: number) => (quantity > 0 ? Math.max(quantity, minimum) : 0)

export function unitPrice(rate: Pick<Rate, 'pricePaise' | 'expressPaise'>, express: { isOn: boolean; surchargeBps: number }) {
  if (!express.isOn) return rate.pricePaise
  return rate.expressPaise || rate.pricePaise + Math.round((rate.pricePaise * express.surchargeBps) / 10_000)
}

/** A price that is given after inspection is 0 until then. */
export const linePrice = (rate: Rate, quantity: number, express = { isOn: false, surchargeBps: 0 }) =>
  rate.unit === 'quote' ? 0 : Math.round((unitPrice(rate, express) * chargedQuantity(rate, quantity)) / 1000)

export type Fees = { pickupPaise: number; returnPaise: number; platformPaise: number; discountPaise: number }
export type Bill = Fees & { servicePaise: number; totalPaise: number }
/** A coupon takes from the service only, so the fees of the riders are always covered. */
export function billOf(lines: readonly number[], fees: Fees): Bill {
  const servicePaise = lines.reduce((sum, paise) => sum + paise, 0)
  const discountPaise = Math.min(fees.discountPaise, servicePaise)
  return { ...fees, discountPaise, servicePaise, totalPaise: servicePaise - discountPaise + fees.pickupPaise + fees.returnPaise + fees.platformPaise }
}

/** What is still to pay, or what goes back. One of the two is always 0. */
export const balanceAfter = (totalPaise: number, paidPaise: number) => ({
  duePaise: Math.max(0, totalPaise - paidPaise),
  refundPaise: Math.max(0, paidPaise - totalPaise),
})

/** How much of a quantity a plan pays for. The rest is charged at the plan's price for extra. */
export function covered(quantity: number, left: number, extraPaise: number) {
  const used = Math.min(quantity, Math.max(0, left))
  return { used, extra: quantity - used, extraPaise: Math.round(((quantity - used) * extraPaise) / 1000) }
}

/** "6.4 kg", "3 pieces" */
export function quantityText(quantity: number, unit: Unit) {
  if (unit === 'quote') return `${quantity / 1000} pc`
  const count = Number((quantity / 1000).toFixed(3))
  const name = unitNames[unit]
  return `${count} ${count === 1 || unit === 'kg' || unit === 'sqft' ? name : `${name}s`}`
}

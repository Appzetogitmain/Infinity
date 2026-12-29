import { HOME_SERVICE_UTC_OFFSET_MINUTES, type HsBill, type HsItem, type HsSettings, type HsSlots } from '@contracts/home-services'
import type { HomeServiceState } from '@contracts/home-services'
import { homeServicesFlow } from './home-services.flow'

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

/** The times that can still be booked, for each day that has one. */
export function slotDays(settings: HsSettings, now = new Date()): HsSlots['days'] {
  const offset = HOME_SERVICE_UTC_OFFSET_MINUTES * MINUTE
  // Midnight of today in India, written as if it were UTC.
  const today = Math.floor((now.getTime() + offset) / DAY) * DAY
  const soonest = now.getTime() + settings.leadMinutes * MINUTE
  return Array.from({ length: settings.daysAhead }, (_, day) => {
    const midnight = today + day * DAY
    const times: string[] = []
    for (let at = settings.openHour * 60; at + settings.slotMinutes <= settings.closeHour * 60; at += settings.slotMinutes) {
      const time = midnight + at * MINUTE - offset
      if (time >= soonest) times.push(new Date(time).toISOString())
    }
    return { date: new Date(midnight).toISOString().slice(0, 10), times }
  }).filter((day) => day.times.length)
}

export const isOpenSlot = (settings: HsSettings, time: string, now = new Date()) => {
  const wanted = Date.parse(time)
  return slotDays(settings, now).some((day) => day.times.some((open) => Date.parse(open) === wanted))
}

/** What a finished booking gives back, in whole paise. */
export const rewardOf = (servicesPaise: number, percent: number) => Math.floor((servicesPaise * percent) / 100)

/** Whether a visit can be booked in this city. */
export const isServed = (cities: string[], city: string) =>
  !cities.length || cities.some((served) => served.trim().toLowerCase() === city.trim().toLowerCase())

type Coupon = { percent: number; flatPaise: number; maxDiscountPaise: number }

/** What a coupon takes off the services. Never more than they cost. */
export function discountOf(coupon: Coupon, itemsPaise: number) {
  const share = Math.round((itemsPaise * coupon.percent) / 100)
  const off = coupon.percent ? Math.min(share, coupon.maxDiscountPaise || share) : coupon.flatPaise
  return Math.min(off, itemsPaise)
}

/** What the professional gets: our share is taken from the work, also from extra work. */
export const earningOf = (servicesPaise: number, commissionPercent: number) =>
  servicesPaise - Math.round((servicesPaise * commissionPercent) / 100)

/** The visit fee counts for each category, as every category is its own visit. */
function visitFeeOf(items: HsItem[], settings: HsSettings) {
  const worth = new Map<string, number>()
  for (const i of items) worth.set(i.categoryId, (worth.get(i.categoryId) ?? 0) + i.pricePaise * i.quantity)
  const paying = [...worth.values()].filter((sum) => !settings.freeVisitFromPaise || sum < settings.freeVisitFromPaise)
  return paying.length * settings.visitFeePaise
}

type Plan = { freeServiceIds: string[]; usesEach: number }
/** How often each free service of a plan is left, after what was booked with it. */
export function planUsesLeft(plan: Plan, booked: Pick<HsItem, 'serviceId' | 'planQuantity'>[]) {
  const left = new Map(plan.freeServiceIds.map((id) => [id, plan.usesEach]))
  for (const { serviceId, planQuantity } of booked) left.set(serviceId, Math.max(0, (left.get(serviceId) ?? 0) - planQuantity))
  return left
}

/** Marks how many of each item the plan pays for. */
export function withPlan(items: HsItem[], left: ReadonlyMap<string, number>): HsItem[] {
  const open = new Map(left)
  return items.map((item) => {
    const planQuantity = Math.min(item.quantity, open.get(item.serviceId) ?? 0)
    open.set(item.serviceId, (open.get(item.serviceId) ?? 0) - planQuantity)
    return { ...item, planQuantity }
  })
}

export type Point = { latitude: number; longitude: number }
/** Whether a point lies inside the corners: a line from it to the east crosses the edge an odd number of times. */
export function isInside({ latitude: y, longitude: x }: Point, polygon: Point[]) {
  let inside = false
  polygon.forEach((a, i) => {
    const b = polygon[(i + polygon.length - 1) % polygon.length] ?? a
    const crosses = a.latitude > y !== b.latitude > y && x < ((b.longitude - a.longitude) * (y - a.latitude)) / (b.latitude - a.latitude) + a.longitude
    if (crosses) inside = !inside
  })
  return inside
}

/** Our share for a professional: that of their level, or the same for everyone. */
export const commissionOf = (settings: HsSettings, level: number) =>
  settings.levelsEnabled ? (settings.levels[level - 1]?.commissionPercent ?? settings.commissionPercent) : settings.commissionPercent

/** The best level whose jobs and rating someone has reached. */
export function earnedLevel(settings: HsSettings, jobsDone: number, rating: number) {
  const at = settings.levels.findIndex((level) => jobsDone >= level.minJobs && rating >= level.minRating)
  return at < 0 ? settings.levels.length : at + 1
}

/** Share of right answers in percent. A question left out is wrong. */
export function scoreOf(questions: { id: string; answer: number }[], answers: { id: string; option: number }[]) {
  const right = questions.filter((q) => answers.find((a) => a.id === q.id)?.option === q.answer).length
  return questions.length ? Math.round((right / questions.length) * 100) : 0
}
/** 80% and more is the best level, a passed test the second. */
export const trainedLevel = (score: number, passPercent: number) => (score >= Math.max(80, passPercent) ? 1 : score >= passPercent ? 2 : 3)
/** One day after the last test. Undefined when it can be taken now. */
export function nextTryAt(last: Date | null, now = Date.now()) {
  const next = last && new Date(last.getTime() + DAY)
  return next && next.getTime() > now ? next : undefined
}

export function billOf(items: HsItem[], settings: HsSettings, coupon?: Coupon & { code: string }, isInstant = false, freeVisits = false): HsBill {
  const itemsPaise = items.reduce((sum, i) => sum + i.pricePaise * i.quantity, 0)
  const savingsPaise = items.reduce((sum, i) => sum + Math.max(0, i.originalPricePaise - i.pricePaise) * i.quantity, 0)
  const planPaise = items.reduce((sum, i) => sum + i.pricePaise * i.planQuantity, 0)
  const visitFeePaise = freeVisits ? 0 : visitFeeOf(items, settings)
  const instantFeePaise = isInstant ? settings.instantFeePaise * new Set(items.map((i) => i.categoryId)).size : 0
  const discountPaise = coupon ? discountOf(coupon, itemsPaise - planPaise) : 0
  const totalPaise = itemsPaise - planPaise - discountPaise + visitFeePaise + instantFeePaise
  return { items, itemsPaise, savingsPaise, visitFeePaise, instantFeePaise, couponCode: coupon?.code ?? '', discountPaise, planPaise, totalPaise }
}

const allows = (from: HomeServiceState, to: HomeServiceState) =>
  (homeServicesFlow.transitions[from] as readonly HomeServiceState[]).includes(to)

/** A customer may cancel until the work starts. */
export const customerMayCancel = (status: HomeServiceState) => allows(status, 'cancelled_by_customer')
export const customerMayReschedule = (status: HomeServiceState) => status === 'created' || status === 'confirmed' || status === 'assigned'

/** What the admin may choose. Assigning has its own action, so it is not in the list. */
export const adminNext = (status: HomeServiceState, isUnpaidOnline: boolean): HomeServiceState[] =>
  homeServicesFlow.transitions[status].filter(
    (to: HomeServiceState) =>
      to !== 'assigned' && to !== 'cancelled_by_customer' && (!isUnpaidOnline || to === 'cancelled_by_admin')
  )

export const adminMayAssign = (status: HomeServiceState, isUnpaidOnline: boolean) =>
  !isUnpaidOnline && (status === 'created' || status === 'confirmed' || status === 'assigned')

/** Why these categories cannot make a box, or undefined. Boxes go one level deep. */
export function boxProblem(wanted: string[], found: { id: string; holds: number }[], boxId?: string) {
  if (!wanted.length) return 'Choose at least one category. An empty box does not show in the app.'
  if (new Set(wanted).size !== found.length) return 'One of these categories is no longer there. Open this page again.'
  if (found.some((c) => c.id === boxId || c.holds > 0)) return 'A box cannot go inside a box.'
  return undefined
}

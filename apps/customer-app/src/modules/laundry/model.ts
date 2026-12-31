import type { LaundryState, OrderCard, OrderDto, RateDto, ServiceId, Unit } from '@shared/contracts/laundry'

/** The rules of the Laundry screens. Nothing here draws or asks the server, so it can be tested on its own. */

export type Line = { rate: RateDto; quantity: number }
/** Things for one shop. Another shop has its own cart: prices, plans and bags are never mixed. */
export type Cart = { shopId: string; shopName: string; kind: 'collect' | 'visit'; lines: Line[]; /** False: "I do not know the weight". */ isFirm: boolean }

const measured: readonly Unit[] = ['kg', 'sqft', 'hour']
/** How much one tap adds, in thousandths: half a kilo, 5 square feet, half an hour or one piece. */
export const stepOf = (unit: Unit) => (unit === 'kg' || unit === 'hour' ? 500 : unit === 'sqft' ? 5000 : 1000)
export const isMeasured = (unit: Unit) => measured.includes(unit)

/** Changes how much of one price is in the cart. The first tap puts the minimum in. */
export function changeLine(lines: readonly Line[], rate: RateDto, by: 1 | -1): Line[] {
  const line = lines.find((one) => one.rate.id === rate.id)
  const step = stepOf(rate.unit)
  if (!line) return by > 0 ? [...lines, { rate, quantity: Math.max(step, rate.unit === 'kg' ? 3000 : 0, rate.minimum) }] : [...lines]
  const quantity = line.quantity + by * step
  // Below the minimum nothing is cheaper, so one tap less takes it out.
  if (quantity < Math.max(step, rate.minimum)) return lines.filter((one) => one !== line)
  return lines.map((one) => (one === line ? { ...one, quantity } : one))
}
export const quantityOf = (lines: readonly Line[], rateId: string) => lines.find(({ rate }) => rate.id === rateId)?.quantity ?? 0

/** A width and a length in feet as an area. */
export const areaOf = (width: number, length: number) => (width > 0 && length > 0 ? Math.round(width * length * 1000) : 0)

/** Work at home and work in the shop are two orders: one has a visit, the other has bags. */
export const placesOf = (offers: readonly { service: ServiceId; places: readonly ('shop' | 'home')[] }[], service: ServiceId) => offers.find((one) => one.service === service)?.places ?? []
export const kindFor = (places: readonly ('shop' | 'home')[]): Cart['kind'] => (places[0] === 'home' ? 'visit' : 'collect')

/* ---------- Where an order is ---------- */

const collected = ['Accepted', 'Collected', 'Approved', 'Cleaning', 'Delivered'] as const
const visited = ['Accepted', 'At your door', 'Approved', 'Done'] as const
export const stepNames = (kind: OrderCard['kind']): readonly string[] => (kind === 'visit' ? visited : collected)
const collectStep: Partial<Record<LaundryState, number>> = { accepted: 0, collected: 1, received: 1, awaiting_approval: 1, confirmed: 2, processing: 3, quality_check: 3, ready: 3, out_for_delivery: 3, delivered: 4, completed: 4 }
const visitStep: Partial<Record<LaundryState, number>> = { accepted: 0, arrived: 1, awaiting_approval: 1, confirmed: 2, processing: 2, completed: 3 }
/** Below 0: there is no way forward to show, such as for a cancelled order. */
export const stepNow = ({ kind, status }: Pick<OrderCard, 'kind' | 'status'>) => (kind === 'visit' ? visitStep : collectStep)[status] ?? -1

/** What the customer reads first, and what happens next. */
export function describe(order: Pick<OrderDto, 'status' | 'kind' | 'duePaise' | 'payBy' | 'pickupBy' | 'refundPaise' | 'returnBy'>): { title: string; body: string } {
  const isUnpaid = order.duePaise > 0 && order.payBy === 'online'
  switch (order.status) {
    case 'pending':
      return { title: 'Waiting for the shop', body: 'You pay nothing if the shop does not answer.' }
    case 'accepted':
      if (order.kind === 'visit') return { title: 'Visit confirmed', body: 'Say the start code only after you agree with the price.' }
      return order.pickupBy === 'counter' ? { title: 'Bring it to the shop', body: 'The shop counts your bags with you.' } : { title: 'Pickup scheduled', body: 'Count your bags with the rider, then say the pickup code.' }
    case 'arrived':
      return { title: 'The professional is here', body: 'They check the work and send you the final price.' }
    case 'collected':
      return { title: 'On the way to the shop', body: 'Your bags are with the rider.' }
    case 'received':
      return { title: 'Being checked', body: 'The shop weighs and checks everything before you pay more.' }
    case 'awaiting_approval':
      return { title: 'Your approval is needed', body: 'Nothing starts before you say yes.' }
    case 'confirmed':
      return isUnpaid ? { title: 'Pay to start', body: 'The work starts as soon as it is paid.' } : { title: 'Confirmed', body: 'The shop starts soon.' }
    case 'processing':
      return { title: order.kind === 'visit' ? 'Work in progress' : 'Being cleaned', body: 'You can see each item below.' }
    case 'quality_check':
      return { title: 'Quality check', body: 'Every piece is looked at before it is packed.' }
    case 'ready':
      return order.returnBy === 'counter' ? { title: 'Ready at the shop', body: 'Say the code below when you fetch it.' } : { title: 'Packed and ready', body: 'A rider brings it back.' }
    case 'out_for_delivery':
      return { title: 'On the way to you', body: 'Count your bags, then say the delivery code.' }
    case 'delivered':
      return { title: 'Delivered', body: 'Check your items. Tell us at once if something is wrong.' }
    case 'completed':
      return { title: 'Completed', body: 'Thank you.' }
    case 'return_requested':
      return { title: 'Coming back unwashed', body: 'The shop gives your bags back as they came.' }
    case 'returning':
      return { title: 'On the way back', body: 'Count your bags, then say the code.' }
    case 'returned':
      return { title: 'Returned', body: 'Your things came back without work.' }
    case 'declined':
      return { title: 'The shop could not do it', body: 'Nothing was charged. Try another shop.' }
    case 'expired':
      return { title: 'The shop did not answer', body: 'Nothing was charged. Try another shop.' }
    case 'cancelled':
      return { title: 'Cancelled', body: order.refundPaise ? 'What you paid is in your wallet.' : 'You paid nothing.' }
  }
}

/** The newest one that fits. Phones do not all have `findLast`. */
export const lastOf = <T>(list: readonly T[], fits: (one: T) => boolean) => [...list].reverse().find(fits)

/** The code to say now, or undefined. A pickup code never opens a delivery. */
export function codeNow(order: Pick<OrderDto, 'tasks' | 'startCode' | 'status'>): { title: string; body: string; code: string } | undefined {
  const task = lastOf(order.tasks, ({ code }) => code !== '')
  if (task?.leg === 'pickup') return { title: 'Pickup code', body: 'Only after you counted the bags together', code: task.code }
  if (task) return { title: task.by === 'counter' ? 'Code for the counter' : 'Delivery code', body: 'Only when all your bags are there', code: task.code }
  return order.startCode && order.status !== 'accepted' ? { title: 'Start code', body: 'Only when you agree with the price', code: order.startCode } : undefined
}

/* ---------- Dates, in India ---------- */

const zone = 'Asia/Kolkata'
export const dayOf = (at: string | number) => new Date(at).toLocaleDateString('en-CA', { timeZone: zone })
const short = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`
export const hoursText = (hour: number) => `${short(hour)} – ${short(hour + 2)}`
export function dayText(day: string, today: string) {
  if (day === today) return 'Today'
  if (day === dayOf(Date.parse(`${today}T12:00:00Z`) + 86_400_000)) return 'Tomorrow'
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC', weekday: 'short' })
}
/** "08:30" as "8:30 am" */
export function clockText(time: string) {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${hour < 12 ? 'am' : 'pm'}`
}
/** "Tomorrow, 10 am – 12 pm" */
export const windowText = (iso: string, today: string) => `${dayText(dayOf(iso), today)}, ${hoursText(Number(new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', timeZone: zone }).slice(0, 2)))}`

/** The time that matters now: when we come, when it is ready, or when it was ordered. */
export function whenText({ createdAt, dueAt, kind, origin, startAt, status }: Pick<OrderCard, 'createdAt' | 'dueAt' | 'kind' | 'origin' | 'startAt' | 'status'>, today: string) {
  if (status === 'delivered') return 'Check your items'
  if (['completed', 'cancelled', 'declined', 'expired', 'returned'].includes(status)) return `Ordered ${dayText(dayOf(createdAt), today)}`
  if (kind === 'visit') return `Visit ${windowText(startAt, today)}`
  if (status === 'pending' || status === 'accepted') return `${origin === 'counter' ? 'At the shop' : 'Pickup'} ${windowText(startAt, today)}`
  return `Ready ${windowText(dueAt, today)}`
}

/** When somebody comes, and when everything is back. A journey that is planned counts more than the promise. */
export function timesOf(order: Pick<OrderDto, 'status' | 'kind' | 'pickupBy' | 'startAt' | 'dueAt' | 'firstDueAt' | 'tasks'>, today: string): string[] {
  const { dueAt, firstDueAt, kind, pickupBy, startAt, status, tasks } = order
  const comes = status === 'pending' || status === 'accepted' ? [`${kind === 'visit' ? 'Visit' : pickupBy === 'counter' ? 'You bring it' : 'Pickup'}: ${windowText(startAt, today)}`] : []
  if (kind === 'visit') return comes
  const back = lastOf(tasks, ({ by, leg, status: now }) => leg === 'return' && by !== 'counter' && ['open', 'assigned', 'arrived', 'carrying'].includes(now))
  return [...comes, back ? `Comes back: ${windowText(back.windowAt, today)}` : `Back by: ${windowText(dueAt, today)}${dueAt === firstDueAt ? '' : ` (first ${windowText(firstDueAt, today)})`}`]
}

/** What is different in a quote, in words: the weight, an item that was found, or one that goes back. */
export const changesIn = <T extends { before: number; quantity: number; beforePaise: number; pricePaise: number; isAccepted: boolean }>(lines: readonly T[]) =>
  lines.filter((line) => !line.isAccepted || line.before !== line.quantity || line.beforePaise !== line.pricePaise)

/** Used and left of a plan, for its bars. A plan without ironing has no bar for it. */
export function planBars(plan: { grams: number; usedGrams: number; pieces: number; usedPieces: number; pickups: number; usedPickups: number }) {
  const kilos = (grams: number) => Number((grams / 1000).toFixed(1))
  return [
    { all: kilos(plan.grams), name: 'Washing', unit: 'kg', used: kilos(plan.usedGrams) }, { all: plan.pieces, name: 'Ironing', unit: 'items', used: plan.usedPieces }, { all: plan.pickups, name: 'Pickups', unit: '', used: plan.usedPickups },
  ].filter(({ all }) => all > 0)
}

/* ---------- The first page ---------- */

/** The picture of the pickup card, in its own points. The design is its lower right part; the rest is sky for wider and higher cards. */
const HERO = { height: 692, width: 1332 }
const DESIGN = { height: 392, width: 842 }
export const heroHeight = (width: number) => Math.ceil(Math.max(150, Math.min(240, (width * DESIGN.height) / DESIGN.width), (width * DESIGN.height) / HERO.width))
/** The whole basket always shows, in the lower right corner and as large beside the words as in the design. */
export function heroPlace(width: number, height: number) {
  const scale = Math.max(Math.min(width / DESIGN.width, height / DESIGN.height), width / HERO.width, height / HERO.height)
  const wide = Math.ceil(HERO.width * scale)
  const high = Math.ceil(HERO.height * scale)
  return { height: high, left: width - wide, top: height - high, width: wide }
}
/** Side by side: four services and one shop on a phone, more on an unfolded phone or a tablet. */
export const columnsFor = (width: number) => ({ shops: width >= 700 ? 2 : 1, tiles: width >= 560 ? 8 : 4 })

/** A running order in a few words, and what a tap is for. */
export function liveText(order: Pick<OrderCard, 'status' | 'kind' | 'title' | 'startAt' | 'dueAt' | 'duePaise' | 'isLate'>, today: string): { title: string; body: string; action: string } {
  const { dueAt, duePaise, kind, startAt, status, title } = order
  const isVisit = kind === 'visit'
  const comes = `${isVisit ? 'Visit' : 'Pickup'} ${windowText(startAt, today)}`
  const back = isVisit ? comes : `${order.isLate ? 'Was due' : 'Delivery'} ${windowText(dueAt, today)}`
  const work = title.split(',')[0]!.replace(/ & Folding$/, '')
  switch (status) {
    case 'pending': return { action: 'Open', body: comes, title: 'Waiting for the shop' }
    case 'accepted': return { action: 'Track', body: comes, title: isVisit ? 'Visit booked' : 'Pickup booked' }
    case 'arrived': return { action: 'Open', body: 'Have your start code ready', title: 'The professional is here' }
    case 'collected': return { action: 'Track', body: back, title: 'On the way to the shop' }
    case 'received': return { action: 'Track', body: back, title: 'Being weighed and checked' }
    case 'awaiting_approval': return { action: 'Review', body: 'Nothing starts before you say yes', title: 'Approve the final price' }
    case 'confirmed': return duePaise > 0 ? { action: 'Open', body: back, title: 'Price approved' } : { action: 'Track', body: back, title: 'Starting soon' }
    case 'processing': return { action: 'Track', body: back, title: `${work} in progress` }
    case 'quality_check': return { action: 'Track', body: back, title: 'Quality check' }
    case 'ready': return { action: 'Track', body: back, title: 'Packed and ready' }
    case 'out_for_delivery': return { action: 'Track', body: 'Have your delivery code ready', title: 'On the way to you' }
    case 'delivered': return { action: 'Open', body: 'Check your items', title: 'Delivered' }
    case 'return_requested': case 'returning': return { action: 'Track', body: 'Your things come back as they were', title: 'Coming back' }
    default: return { action: 'Open', body: comes, title: 'Your order' }
  }
}
/** The four best known services first, then what the shops here offer. */
export function servicesHere(shops: readonly { services: readonly ServiceId[] }[] | undefined, all: readonly ServiceId[], count: number): ServiceId[] {
  const best: ServiceId[] = ['wash_fold', 'dry_cleaning', 'steam_ironing', 'shoe_cleaning', 'bag_cleaning', 'sofa_cleaning', 'carpet_cleaning', 'tailoring']
  const order = [...new Set([...best, ...all])]
  const here = shops?.length ? order.filter((id) => shops.some(({ services }) => services.includes(id))) : []
  return [...new Set([...here.filter((id) => all.includes(id)), ...order])].slice(0, count)
}

import type { ItemStage, LaundryState, OrderCard, ServiceId, Unit } from '@shared/contracts/laundry'
import type { OwnShop, PartnerOrder, Role } from '@shared/contracts/laundry/partner'

/** The rules of the Laundry screens for shops. Nothing here draws or asks the server, so it can be tested on its own. */

/* ---------- What is typed ---------- */

/** "79" → 7900. Undefined when it is not an amount. */
export const toPaise = (text: string) => (/^\d{1,7}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : undefined)
export const inForm = (paise: number) => String(paise / 100)
export function rupees(paise: number) {
  const [whole = '0', part] = (Math.abs(paise) / 100).toFixed(paise % 100 ? 2 : 0).split('.')
  return `${paise < 0 ? '−' : ''}₹${whole.replace(/(\d)(?=(\d\d)+\d$)/g, '$1,')}${part ? `.${part}` : ''}`
}
const parted: readonly Unit[] = ['kg', 'sqft', 'hour']
/** "6.4" kg → 6400, "3" shirts → 3000. Undefined when it is not a number, or half a shirt. */
export function toQuantity(text: string, unit: Unit) {
  const clean = text.trim().replace(',', '.')
  if (!(parted.includes(unit) ? /^\d{1,4}(\.\d{1,3})?$/ : /^\d{1,4}$/).test(clean)) return undefined
  return Math.round(Number(clean) * 1000)
}
export const fromQuantity = (quantity: number) => String(quantity / 1000)
/** "9:5" is refused, "9:05" → "09:05". Undefined when it is not a time. */
export function toTime(text: string) {
  const found = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(text.trim())
  return found ? `${found[1]!.padStart(2, '0')}:${found[2]}` : undefined
}
/** An id for one action, so that sending it again after a lost answer changes nothing. */
export const newUuid = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (letter) => (letter === 'x' ? Math.floor(Math.random() * 16) : 8 + Math.floor(Math.random() * 4)).toString(16))

/* ---------- Days and windows, in India whatever the clock of the phone says ---------- */

const INDIA = 330 * 60_000
const DAY = 86_400_000
const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const dayOf = (at: string | number) => new Date(new Date(at).getTime() + INDIA).toISOString().slice(0, 10)
export const nextDays = (count: number, now: number, skip = 0) => Array.from({ length: count }, (_, i) => dayOf(now + (skip + i) * DAY))
export const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay()
export function dayText(day: string, today: string) {
  if (day === today) return 'Today'
  if (Date.parse(day) - Date.parse(today) === DAY) return 'Tomorrow'
  const at = new Date(`${day}T00:00:00Z`)
  return `${names[at.getUTCDay()]} ${at.getUTCDate()} ${months[at.getUTCMonth()]}`
}
const short = (hour: number) => `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`
export const hoursText = (hour: number) => `${short(hour)} – ${short(hour + 2)}`
/** "Tomorrow, 10 am – 12 pm" */
export const windowText = (iso: string, today: string) => `${dayText(dayOf(iso), today)}, ${hoursText(new Date(Date.parse(iso) + INDIA).getUTCHours())}`
export function timeText(iso: string, today: string) {
  const at = new Date(Date.parse(iso) + INDIA)
  return `${dayText(dayOf(iso), today)}, ${at.getUTCHours() % 12 || 12}:${String(at.getUTCMinutes()).padStart(2, '0')} ${at.getUTCHours() < 12 ? 'am' : 'pm'}`
}
const hourOf = (time: string) => Number(time.slice(0, 2)) + Number(time.slice(3)) / 60
/** The two-hour windows in which the shop is open. The server checks closed days too. */
export const hoursOn = ({ openTime, closeTime, daysOff }: Pick<OwnShop, 'openTime' | 'closeTime' | 'daysOff'>, day: string, now: number) =>
  daysOff.includes(weekdayOf(day)) ? [] : [8, 10, 12, 14, 16, 18].filter((hour) => hour >= hourOf(openTime) && hour + 2 <= hourOf(closeTime) && Date.parse(`${day}T00:00:00Z`) - INDIA + hour * 3_600_000 >= now)

/* ---------- What the shop is, and so what its first pages are ---------- */

export type TabId = 'home' | 'orders' | 'work' | 'calendar' | 'customers' | 'subscribers' | 'journeys' | 'earnings' | 'more'
const washing: readonly ServiceId[] = ['wash_fold', 'steam_ironing']
const tagged: readonly ServiceId[] = ['dry_cleaning', 'shoe_cleaning', 'bag_cleaning', 'carpet_cleaning', 'curtain_cleaning', 'premium_care', 'wedding_dress']
const sewing: readonly ServiceId[] = ['alterations', 'tailoring']
const atHome: readonly ServiceId[] = ['sofa_cleaning', 'home_organisation', 'concierge']

/** Which kinds of work a shop does. */
export function kindsOf(services: readonly Pick<OwnShop['services'][number], 'service' | 'isOn' | 'places'>[]) {
  const on = services.filter(({ isOn }) => isOn)
  const has = (list: readonly ServiceId[]) => on.some(({ service }) => list.includes(service))
  return { hasPlans: on.some(({ service }) => service === 'subscription'), isHome: has(atHome) || on.some(({ places }) => places.includes('home')), isSewing: has(sewing), isTagged: has(tagged), isWashing: has(washing) }
}

/** The bar at the bottom, after the services and the role. A mixed shop has one page for all of its work. */
export function tabsFor(services: OwnShop['services'], role: Role): (readonly [TabId, string])[] {
  if (role === 'rider') return [['journeys', 'Journeys'], ['more', 'More']]
  if (role === 'production') return [['work', 'Work'], ['more', 'More']]
  if (role === 'professional') return [['calendar', 'Calendar'], ['work', 'Work'], ['more', 'More']]
  if (role === 'accountant') return [['earnings', 'Earnings'], ['more', 'More']]
  const { hasPlans, isHome, isSewing, isTagged, isWashing } = kindsOf(services)
  const work = (label: string): (readonly [TabId, string])[] => [['home', 'Home'], ['orders', 'Orders'], ['work', label], ['customers', 'Customers'], ['more', 'More']]
  const count = [isWashing, isTagged, isSewing, isHome].filter(Boolean).length
  if (count > 1) return work('Operations')
  if (isSewing) return [['home', 'Home'], ['orders', 'Orders'], ['calendar', 'Fittings'], ['customers', 'Customers'], ['more', 'More']]
  if (isHome) return [['home', 'Home'], ['orders', 'Requests'], ['calendar', 'Calendar'], ['customers', 'Customers'], ['more', 'More']]
  if (isTagged) return work('Garments')
  return hasPlans ? [['home', 'Home'], ['orders', 'Orders'], ['subscribers', 'Subscribers'], ['work', 'Processing'], ['more', 'More']] : work('Processing')
}

/** The ticks of the sign-up, as services. The owner can change them before anything is sent. */
const offered: Record<string, readonly ServiceId[]> = {
  Washing: ['wash_fold'], 'Dry cleaning': ['dry_cleaning'], Ironing: ['steam_ironing'], 'Shoe cleaning': ['shoe_cleaning'], 'Bag cleaning': ['bag_cleaning'], 'Carpets and curtains': ['carpet_cleaning', 'curtain_cleaning'], 'Sofa cleaning': ['sofa_cleaning'],
  'Pickup and delivery': ['pickup_delivery'], Alterations: ['alterations'],
}
export const suggested = (offers: readonly string[]) => offers.flatMap((offer) => offered[offer] ?? [])

/** Usual names for a price list. The shop types its own price; a line without one is left out. */
export const starters: Partial<Record<ServiceId, readonly (readonly [name: string, unit: Unit, group: string])[]>> = {
  alterations: [['Trouser length', 'piece', 'men'], ['Waist', 'piece', 'any'], ['Shirt fitting', 'piece', 'men'], ['Blouse fitting', 'piece', 'women'], ['Zip', 'piece', 'any'], ['Buttons', 'piece', 'any'], ['Dress alteration', 'piece', 'women']],
  bag_cleaning: [['Handbag', 'piece', 'accessories'], ['Backpack', 'piece', 'accessories'], ['Trolley bag', 'piece', 'accessories']],
  carpet_cleaning: [['Carpet', 'sqft', 'household'], ['Door mat', 'piece', 'household']],
  concierge: [['Errand', 'hour', 'any']],
  curtain_cleaning: [['Curtain', 'panel', 'household'], ['Curtain by area', 'sqft', 'household']],
  dry_cleaning: [['Shirt', 'piece', 'men'], ['T-shirt', 'piece', 'any'], ['Jeans', 'piece', 'any'], ['Saree', 'piece', 'ethnic'], ['Blazer', 'piece', 'men'], ['Suit', 'piece', 'men'], ['Lehenga', 'piece', 'ethnic'], ['Bedsheet', 'piece', 'bedding'], ['Blanket', 'piece', 'winter']],
  home_organisation: [['Organising', 'hour', 'any'], ['Wardrobe', 'package', 'any']],
  premium_care: [['Premium wash', 'kg', 'premium'], ['Leather jacket', 'quote', 'premium']],
  shoe_cleaning: [['Sneakers', 'pair', 'footwear'], ['Leather shoes', 'pair', 'footwear'], ['Suede shoes', 'pair', 'footwear']],
  sofa_cleaning: [['Sofa', 'seat', 'household']],
  steam_ironing: [['Shirt', 'piece', 'men'], ['T-shirt', 'piece', 'any'], ['Jeans', 'piece', 'any'], ['Saree', 'piece', 'ethnic'], ['Blazer', 'piece', 'men'], ['Suit', 'piece', 'men'], ['Bedsheet', 'piece', 'bedding'], ['Ironing by weight', 'kg', 'any']],
  tailoring: [['Shirt', 'piece', 'men'], ['Trousers', 'piece', 'men'], ['Blouse', 'piece', 'women'], ['Salwar suit', 'piece', 'women'], ['Made to measure', 'quote', 'any']],
  wash_fold: [['Wash and fold', 'kg', 'any'], ['Laundry bag, up to 6 kg', 'bag', 'any'], ['Wash and iron', 'kg', 'any'], ['Bedsheet', 'piece', 'bedding']],
  wedding_dress: [['Wedding lehenga', 'quote', 'ethnic'], ['Sherwani', 'quote', 'ethnic'], ['Wedding gown', 'quote', 'women']],
}

/* ---------- What comes next with an order ---------- */

export type Action = 'accept' | 'give-rider' | 'receive' | 'scan-in' | 'arrive' | 'inspect' | 'money' | 'start' | 'start-visit' | 'finish-visit' | 'pack' | 'send' | 'hand-out' | 'release'
type May = (permission: 'manage' | 'counter' | 'inspect' | 'work' | 'quality' | 'visit') => boolean
type ForNext = Pick<PartnerOrder, 'status' | 'kind' | 'pickupBy' | 'returnBy' | 'duePaise' | 'payBy' | 'hasSplitConsent'> & {
  tasks: readonly Pick<PartnerOrder['tasks'][number], 'leg' | 'status' | 'by' | 'failReason'>[]
  items: readonly Pick<PartnerOrder['items'][number], 'isAccepted' | 'stage' | 'isChecked'>[]
}
const running = ['open', 'assigned', 'arrived', 'carrying']

/** Only what the server allows now and this person may do, the most important first. */
export function actionsFor(order: ForNext, may: May): Action[] {
  const { status } = order
  const task = [...order.tasks].reverse().find((one) => running.includes(one.status))
  const open = order.items.filter(({ isAccepted }) => isAccepted)
  const isPayable = !['pending', 'awaiting_approval', 'return_requested', 'returning', 'returned', 'cancelled', 'declined', 'expired'].includes(status)
  const canPack = open.length > 0 && (open.every(({ isChecked, stage }) => isChecked || stage === 'packed') || (order.hasSplitConsent && open.some(({ isChecked, stage }) => isChecked && stage !== 'packed')))
  const isSending = status === 'ready' || status === 'return_requested'
  const found: (Action | false)[] = [
    status === 'pending' && (may('counter') || may('manage')) && 'accept',
    task?.leg === 'pickup' && task.by === 'own' && task.status === 'open' && (may('counter') || may('manage')) && 'give-rider',
    task?.status === 'carrying' && (task.leg === 'pickup' || task.failReason !== '') && (may('counter') || may('inspect')) && 'scan-in',
    status === 'accepted' && order.kind === 'collect' && task?.status !== 'carrying' && (may('counter') || may('inspect')) && 'receive',
    status === 'accepted' && order.kind === 'visit' && may('visit') && 'arrive',
    (status === 'received' || status === 'arrived') && (may('inspect') || may('visit')) && 'inspect',
    status === 'confirmed' && order.kind === 'collect' && (order.duePaise === 0 || order.payBy === 'cash') && (may('work') || may('inspect')) && 'start',
    status === 'confirmed' && order.kind === 'visit' && (order.duePaise === 0 || order.payBy === 'cash') && may('visit') && 'start-visit',
    status === 'processing' && order.kind === 'visit' && may('visit') && 'finish-visit',
    ['processing', 'quality_check'].includes(status) && order.kind === 'collect' && canPack && may('quality') && 'pack',
    isSending && !task && (may('counter') || may('quality')) && 'send',
    isSending && task?.leg === 'return' && task.by === 'own' && task.status === 'open' && (may('counter') || may('manage')) && 'give-rider',
    isSending && task?.leg === 'return' && task.by !== 'counter' && (task.status === 'assigned' || task.status === 'arrived') && (may('counter') || may('quality')) && 'hand-out',
    isSending && task?.by === 'counter' && may('counter') && 'release',
    order.duePaise > 0 && isPayable && may('counter') && 'money',
  ]
  return found.filter((one): one is Action => one !== false)
}

/** What the shop waits for when there is nothing for it to do. */
export function waitingFor(order: Pick<ForNext, 'status' | 'kind' | 'duePaise' | 'payBy' | 'tasks' | 'pickupBy'>) {
  const task = [...order.tasks].reverse().find((one) => running.includes(one.status))
  switch (order.status) {
    case 'accepted':
      return order.kind === 'visit' ? 'The visit is planned.' : order.pickupBy === 'counter' ? 'The customer brings it to the counter.' : task?.status === 'open' ? 'Looking for a rider.' : 'A rider collects it.'
    case 'collected':
      return 'The rider brings the bags. Scan each one when they arrive.'
    case 'awaiting_approval':
      return 'The customer looks at your quote. Nothing may be washed before they say yes.'
    case 'confirmed':
      return order.duePaise > 0 && order.payBy === 'online' ? 'Approved. Wait for the payment before you start.' : 'Approved. You can start.'
    case 'ready':
      return task?.by === 'counter' ? 'The customer fetches it at the counter.' : task?.status === 'open' ? 'Looking for a rider.' : task ? 'The rider collects the bags. Scan each one out.' : 'Packed. Plan the way back.'
    case 'out_for_delivery':
      return task?.failReason ? 'It could not be delivered. The rider brings the bags back.' : 'On the way to the customer.'
    case 'return_requested':
      return 'Do not wash it. Give it back as it came.'
    case 'returning':
      return 'On the way back to the customer, without work.'
    case 'delivered':
      return 'Delivered. The money is free when the time for complaints is over.'
    default:
      return ''
  }
}

export const toneOf = ({ status, isLate }: Pick<OrderCard, 'status' | 'isLate'>) =>
  isLate ? 'danger' : ['pending', 'return_requested'].includes(status) ? 'warning' : ['ready', 'delivered', 'completed'].includes(status) ? 'success' : ['cancelled', 'declined', 'expired', 'returned'].includes(status) ? 'neutral' : 'info'
/** The names a shop uses. The customer reads other ones. */
export const shopStateNames: Record<LaundryState, string> = {
  accepted: 'Accepted', arrived: 'At the customer', awaiting_approval: 'Waits for a yes', cancelled: 'Cancelled', collected: 'With the rider', completed: 'Completed', confirmed: 'Approved', declined: 'Declined', delivered: 'Delivered', expired: 'Missed',
  out_for_delivery: 'Out for delivery', pending: 'New', processing: 'In work', quality_check: 'Quality check', ready: 'Ready', received: 'To inspect', return_requested: 'Give back', returned: 'Given back', returning: 'Going back',
}

/** Labels for bags: B01, B02 for what comes in and R01 for what is packed. Numbers that are used are skipped. */
export function nextLabels(letter: 'B' | 'R', count: number, used: readonly string[]) {
  const free: string[] = []
  for (let n = 1; free.length < count; n++) {
    const label = `${letter}${String(n).padStart(2, '0')}`
    if (!used.includes(label)) free.push(label)
  }
  return free
}

/** The steps a piece can go to from here, without the packing, which has its own page. */
export const laterStages = (stages: readonly ItemStage[], now: ItemStage) => stages.slice(stages.indexOf(now) + 1).filter((stage) => stage !== 'packed')

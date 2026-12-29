import type { BeautyDeliveryDto } from '@shared/contracts/beauty/delivery'
import type { FoodOrderDto } from '@shared/contracts/food'
import type { GroceryOrderDto } from '@shared/contracts/grocery'
import type { LaundryTaskDto } from '@shared/contracts/laundry/driver'

/** A delivery of Food, Grocery, Beauty or Laundry, and what the driver reads and does with it. No screens here. */
export type Business = 'food' | 'grocery' | 'beauty' | 'laundry'
export const businesses: Business[] = ['food', 'grocery', 'beauty', 'laundry']
export const names: Record<Business, { label: string; store: string }> = {
  beauty: { label: 'Beauty', store: 'salon' },
  food: { label: 'Food', store: 'restaurant' },
  grocery: { label: 'Grocery', store: 'store' },
  laundry: { label: 'Laundry', store: 'shop' },
}

export type Spot = { latitude: number; longitude: number }
/** Said when a business does not answer while the others do. */
export const unavailable = (failed: Business[]) =>
  failed.length
    ? `${failed.map((business) => names[business].label).join(' and ')} deliveries are not available right now.`
    : ''

export type Item = { name: string; detail: string; quantity: number }

export type Delivery = {
  business: Business
  id: string
  /** Unique over all businesses. */
  key: string
  number: string
  status: string
  store: { name: string; address: string; phone: string; location: Spot | null }
  customer: { name: string; phone: string | null }
  drop: Spot
  dropAddress: string
  /** From the store to the customer. */
  distanceKm: number
  items: Item[]
  totalPaise: number
  tipPaise: number
  /** What the driver earns, the tip included. */
  payPaise: number
  paymentMethod: string
  paymentStatus: string
  note: string
  /** When drivers were last asked to take it. */
  askedAt: string
  createdAt: string
  events: { status: string; reason: string | null; at: string }[]
  /** Only of Laundry: a collection or a return, with its bags and its own steps. */
  task?: LaundryTaskDto
}

type AnyOrder = FoodOrderDto | GroceryOrderDto

const addressOf = ({ line, landmark, city, pincode }: AnyOrder['address']) =>
  [line, landmark, city, pincode].filter(Boolean).join(', ')

const common = (business: Business, order: AnyOrder) => ({
  askedAt: order.askedAt ?? order.createdAt,
  business,
  createdAt: order.createdAt,
  // Before the order is ours the number is left out: null from Food, empty from Grocery.
  customer: { name: order.customer.name, phone: order.customer.phone || null },
  distanceKm: order.distanceKm,
  drop: order.address.location,
  dropAddress: addressOf(order.address),
  events: order.events,
  id: order.id,
  key: `${business}:${order.id}`,
  note: order.note,
  number: order.number,
  payPaise: order.riderPayPaise ?? 0,
  paymentMethod: order.paymentMethod,
  paymentStatus: order.paymentStatus,
  status: order.status,
  totalPaise: order.bill.totalPaise,
})

export const fromFood = (order: FoodOrderDto): Delivery => ({
  ...common('food', order),
  items: order.lines.map(({ name, variantName, addons, quantity }) => ({
    detail: [
      variantName,
      ...addons.map((a) => (a.quantity > 1 ? `${a.name} x${a.quantity}` : a.name)),
    ]
      .filter(Boolean)
      .join(', '),
    name,
    quantity,
  })),
  store: order.restaurant,
  tipPaise: order.bill.tipPaise,
})

export const fromGrocery = (order: GroceryOrderDto): Delivery => ({
  ...common('grocery', order),
  items: order.lines.map(({ name, packLabel, quantity }) => ({
    detail: packLabel,
    name,
    quantity,
  })),
  store: {
    address: order.store.address,
    location: order.storeLocation,
    name: order.store.name,
    phone: order.store.phone,
  },
  tipPaise: 0,
})

export const fromBeauty = (order: BeautyDeliveryDto): Delivery => ({
  askedAt: order.askedAt,
  business: 'beauty',
  createdAt: order.createdAt,
  customer: order.customer,
  distanceKm: order.distanceKm,
  drop: order.address.location,
  dropAddress: addressOf(order.address),
  events: order.events,
  id: order.id,
  items: order.lines.map(({ name, quantity }) => ({ detail: '', name, quantity })),
  key: `beauty:${order.id}`,
  note: '',
  number: order.number,
  payPaise: order.riderPayPaise,
  // The products are paid for in one go: all of it in cash, or nothing.
  paymentMethod: order.cashPaise ? 'cash' : 'online',
  paymentStatus: order.cashPaise && order.status !== 'delivered' ? 'due' : 'paid',
  status: order.status,
  store: order.store,
  tipPaise: 0,
  totalPaise: order.totalPaise,
})

/** The words of the other businesses for where a journey is, so lists and sums treat it the same. */
const laundryStatus: Record<LaundryTaskDto['status'], string> = {
  arrived: 'reached_pickup',
  assigned: 'ready_for_pickup',
  cancelled: 'cancelled',
  carrying: 'picked_up',
  done: 'delivered',
  failed: 'cancelled',
  open: 'ready_for_pickup',
}

/** A collection goes from the customer to the shop, and a return from the shop to the customer. */
export function fromLaundry(task: LaundryTaskDto): Delivery {
  const home = {
    address: addressOf(task.address),
    location: task.address.location,
    // Before the journey is ours the server tells neither the name nor the number.
    name: task.customer.name || 'Customer',
    phone: task.customer.phone,
  }
  const [from, to] = task.leg === 'pickup' ? [home, task.shop] : [task.shop, home]
  const status = laundryStatus[task.status]
  return {
    askedAt: task.askedAt,
    business: 'laundry',
    createdAt: task.createdAt,
    customer: { name: to.name, phone: to.phone || null },
    distanceKm: task.distanceKm,
    drop: to.location,
    dropAddress: to.address,
    events: task.doneAt ? [{ at: task.doneAt, reason: task.failReason || null, status }] : [],
    id: task.id,
    items: [
      {
        detail: task.bagCodes.join(', '),
        name: task.isUnprocessed ? 'Laundry bags, not cleaned' : 'Laundry bags',
        quantity: task.bags,
      },
    ],
    key: `laundry:${task.id}`,
    note: task.note,
    number: task.number,
    payPaise: task.payPaise,
    paymentMethod: task.cashPaise ? 'cash' : 'online',
    paymentStatus: task.cashPaise && task.status !== 'done' ? 'due' : 'paid',
    status,
    store: { address: from.address, location: from.location, name: from.name, phone: from.phone ?? '' },
    task,
    tipPaise: 0,
    // Only the cash to take. A rider never needs the price of the cleaning.
    totalPaise: task.cashPaise,
  }
}

type Journey = Pick<LaundryTaskDto, 'leg' | 'status' | 'failReason'>
/** What the captain does next. "wait": the shop scans the bags, and the page follows by itself. */
export function laundryStep({ leg, status, failReason }: Journey): 'arrive' | 'collect' | 'wait' | 'hand-over' | null {
  if (status === 'assigned') return 'arrive'
  if (status === 'arrived') return leg === 'pickup' ? 'collect' : 'wait'
  if (status === 'carrying') return leg === 'pickup' || failReason ? 'wait' : 'hand-over'
  return null
}
export const laundryParts: Record<LaundryTaskDto['leg'], string[]> = {
  pickup: ['To customer', 'Count bags', 'To the shop', 'Shop scans'],
  return: ['To the shop', 'Shop scans', 'To customer', 'Hand over'],
}
export const laundryDone = ({ status }: Pick<Journey, 'status'>) =>
  ({ arrived: 2, assigned: 1, cancelled: 0, carrying: 3, done: 4, failed: 0, open: 1 })[status]
/** Whether the way leads to the customer now. Bags that could not be delivered go back to the shop. */
export const goesToCustomer = ({ leg, status, failReason }: Journey) =>
  leg === 'pickup' ? status !== 'carrying' : status === 'carrying' && !failReason

export function describeLaundry(task: Pick<LaundryTaskDto, 'leg' | 'status' | 'failReason' | 'bagCodes' | 'rack' | 'isUnprocessed'>) {
  const isPickup = task.leg === 'pickup'
  switch (task.status) {
    case 'open':
    case 'assigned':
      return isPickup
        ? { body: 'Collect the laundry bags.', title: 'Go to the customer' }
        : { body: task.rack ? `The bags are on rack ${task.rack}.` : 'Collect the packed bags.', title: 'Go to the shop' }
    case 'arrived':
      return isPickup
        ? { body: 'Then ask for the pickup code.', title: 'Count the bags together' }
        : { body: 'The shop scans each bag out to you.', title: 'Take the bags' }
    case 'carrying':
      if (isPickup) return { body: 'The shop scans each bag. Then you are done.', title: 'Bring the bags to the shop' }
      return task.failReason
        ? { body: 'They are with you until the shop has scanned them.', title: 'Bring the bags back to the shop' }
        : { body: task.isUnprocessed ? 'They go back without cleaning.' : 'Count them together, then ask for the delivery code.', title: 'Bring the bags to the customer' }
    case 'done':
      return { body: 'Well done.', title: isPickup ? 'The shop has the bags' : 'Delivered' }
    default:
      return { body: task.failReason || 'You do not have to do anything.', title: 'Order cancelled' }
  }
}

/** Labels for bags that have none yet: B01, B02. A captain can type the numbers of reusable bags instead. */
export const bagLabels = (count: number, typed = '') => {
  const own = typed.split(/[,\s]+/).map((one) => one.trim().toUpperCase()).filter(Boolean)
  return own.length ? [...new Set(own)] : Array.from({ length: count }, (_, i) => `B${String(i + 1).padStart(2, '0')}`)
}

export const itemCount = ({ items }: Pick<Delivery, 'items'>) =>
  items.reduce((sum, item) => sum + item.quantity, 0)

export const isCancelled = ({ status }: Pick<Delivery, 'status'>) => status.startsWith('cancelled')
export const isOver = (delivery: Pick<Delivery, 'status'>) =>
  delivery.status === 'delivered' || isCancelled(delivery)

const beforeStore = ['confirmed', 'preparing', 'ready_for_pickup']
/** The order can be given back until it is picked up. */
export const canRelease = ({ status }: Pick<Delivery, 'status'>) =>
  beforeStore.includes(status) || status === 'reached_pickup'
/** Until the order is picked up, the way leads to the store. */
export const goesToStore = canRelease

export type RiderStatus = 'reached_pickup' | 'picked_up' | 'reached_drop' | 'delivered'

/** The one thing to do next, or null when the delivery is over. */
export function nextStep({
  business,
  status,
}: Pick<Delivery, 'business' | 'status'>): {
  to: RiderStatus
  label: string
  needsCode: boolean
} | null {
  if (beforeStore.includes(status))
    return {
      label: `I have reached the ${names[business].store}`,
      needsCode: false,
      to: 'reached_pickup',
    }
  if (status === 'reached_pickup')
    return { label: 'I picked up the order', needsCode: false, to: 'picked_up' }
  if (status === 'picked_up')
    return { label: 'I have reached the customer', needsCode: false, to: 'reached_drop' }
  if (status === 'reached_drop') return { label: 'Delivered', needsCode: true, to: 'delivered' }
  return null
}

/** The parts of a delivery, and how many of them are done. */
export const deliveryParts = ['To store', 'At store', 'On the way', 'At the door']
export const partsDone = ({ status }: Pick<Delivery, 'status'>) =>
  beforeStore.includes(status)
    ? 1
    : ({ delivered: 4, picked_up: 3, reached_drop: 4, reached_pickup: 2 }[status] ?? 0)

/** Why it was cancelled, when someone said. */
export const cancelReason = ({ events }: Pick<Delivery, 'events'>) =>
  [...events].reverse().find((event) => event.status.startsWith('cancelled'))?.reason ?? ''

/** What the driver reads at the top of the delivery. */
export function describe(delivery: Delivery): { title: string; body: string } {
  if (delivery.task) return describeLaundry(delivery.task)
  const { store } = names[delivery.business]
  switch (delivery.status) {
    case 'confirmed':
    case 'preparing':
      return { title: `Go to the ${store}`, body: 'The order is being prepared.' }
    case 'ready_for_pickup':
      return { title: `Go to the ${store}`, body: 'The order is ready.' }
    case 'reached_pickup':
      return { title: 'Collect the order', body: 'Check the items before you leave.' }
    case 'picked_up':
      return { title: 'Deliver to the customer', body: delivery.dropAddress }
    case 'reached_drop':
      return { title: 'Hand over the order', body: 'Ask the customer for the 4-digit code.' }
    case 'delivered':
      return { title: 'Delivered', body: 'Well done.' }
    default:
      return isCancelled(delivery)
        ? {
            title: 'Order cancelled',
            body: cancelReason(delivery) || 'You do not have to do anything.',
          }
        : { title: `${names[delivery.business].label} delivery`, body: '' }
  }
}

/** Cash the driver still has to take at the door. */
export const cashDue = ({
  paymentStatus,
  totalPaise,
}: Pick<Delivery, 'paymentStatus' | 'totalPaise'>) => (paymentStatus === 'due' ? totalPaise : 0)
/** Cash the driver took for a finished delivery. */
export const cashTaken = ({
  status,
  paymentMethod,
  totalPaise,
}: Pick<Delivery, 'status' | 'paymentMethod' | 'totalPaise'>) =>
  status === 'delivered' && paymentMethod === 'cash' ? totalPaise : 0

/** When it was delivered or cancelled, or else when it was ordered. */
export const endedAt = ({ events, createdAt }: Pick<Delivery, 'events' | 'createdAt'>) =>
  [...events]
    .reverse()
    .find((event) => event.status === 'delivered' || event.status.startsWith('cancelled'))?.at ??
  createdAt

/** Changes when drivers are asked again, so the phone rings again. */
export const ringKey = ({ key, askedAt }: Pick<Delivery, 'key' | 'askedAt'>) => `${key}@${askedAt}`

/** All businesses together, the longest waiting request first. Skipped ones are left out until they are sent again. */
export const openOffers = <T extends Pick<Delivery, 'key' | 'askedAt'>>(
  offers: T[],
  skipped: ReadonlySet<string>
) =>
  offers
    .filter((offer) => !skipped.has(ringKey(offer)))
    .sort((a, b) => a.askedAt.localeCompare(b.askedAt))

/** Meters in a straight line. */
export function metersBetween(a: Spot, b: Spot) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.latitude - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(((b.longitude - a.longitude) * rad) / 2) ** 2
  return 12_742_000 * Math.asin(Math.sqrt(h))
}

/** Opens the way in Google Maps, by address when the place has no position. */
export const directions = (location: Spot | null, address: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${
    location ? `${location.latitude},${location.longitude}` : encodeURIComponent(address)
  }&travelmode=driving`

export const phoneLink = (phone: string) => `tel:${/^\d{10}$/.test(phone) ? '+91' : ''}${phone}`

export type Sum = { count: number; paise: number }
export const addSums = (a: Sum, b: Sum): Sum => ({
  count: a.count + b.count,
  paise: a.paise + b.paise,
})
/** The driver keeps their pay out of the cash. Above zero: cash to hand in. Below zero: we owe them. */
export const toHandIn = (cashPaise: number, payPaise: number) => cashPaise - payPaise

/** Pages of deliveries that open over the tabs. */
export type DeliveryRoute =
  | { name: 'delivery'; business: Business; id: string }
  | { name: 'deliveryHelp'; about?: { business: Business; id: string; number: string } }
  | { name: 'deliveryTicket'; id: string }

/** How long drivers have been asked. A request has no time limit, so this only counts up. */
export function askedAgo(askedAt: string, now: number) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(askedAt)) / 1000))
  if (seconds < 60) return `${seconds}s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`
  return `${Math.floor(seconds / 3600)} h ago`
}

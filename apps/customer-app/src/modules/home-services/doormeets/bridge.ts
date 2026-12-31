import { z } from 'zod'
import { accountSchema } from '@shared/contracts/accounts'
import { addressSchema } from '@shared/contracts/addresses'
import type { Address } from '@shared/contracts/addresses'
import {
  hsBillSchema, hsBookingSchema, hsBookingsSchema, hsCategoryPageSchema, hsContentSchema, hsCouponsSchema, hsHomeSchema, hsMyPlanSchema, hsNotificationsSchema, hsPlaceSchema, hsPlansSchema,
  hsRewardsSchema, hsServiceSchema, hsServicesSchema, hsSettingsSchema, hsSlotsSchema,
} from '@shared/contracts/home-services'
import type { HsBill, HsBooking, HsCategory, HsContentKey, HsRewards, HsService, HsSettings } from '@shared/contracts/home-services'
import { ApiRequestError } from '@shared/contracts/http'
import { paymentStartSchema, walletSchema } from '@shared/contracts/payments'
import { supportTicketDetailSchema, supportTicketSchema } from '@shared/contracts/support'
import { api } from '../../../api'
import type { User } from '../../../auth'
import { newId } from '../../../kit/format'
import { phonePoint } from '../../../PlaceSearch'
import { readSaved, storage as phone } from '../../../storage'
import { toDelivery } from '../../../places'
import { reverseGeocode } from './api/places'
import { picture } from './config'
import { storage } from './storage'
import { amPm, byCategory, clock, timeOn } from './times'

/**
 * The pages of Doormeets ask for the answers of its own server. This file gives them those answers from Infinity:
 * the same shapes, with the data, the login, the prices and the payments of Infinity.
 */

// The shapes of Doormeets are not described anywhere, so they stay open here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Obj = Record<string, any>
const at = '/home-services'
const post = (body?: unknown, headers?: Record<string, string>) => ({ body, method: 'POST' as const, ...(headers ? { headers } : {}) })
const rs = (paise: number) => paise / 100
const paise = (rupees: unknown) => Math.round((Number(rupees) || 0) * 100)

/* ---------- Session ---------- */

let user: User | undefined
const digits = (phoneNumber: string) => phoneNumber.replace(/\D/g, '').slice(-10)

/** Called before the pages open: who is logged in and where they are. */
export async function openSession(who: User) {
  user = who
  await storage.load()
  const old = storage.getItem('owner')
  if (old !== who.phone) for (const key of storage.keys()) storage.removeItem(key)
  storage.setItem('owner', who.phone)
  // The pages only look whether there is one. The real one is sent by Infinity.
  storage.setItem('accessToken', 'infinity')
  storage.setItem('themeMode', 'light')
  storage.setItem('hasSeenWelcome', 'true')
  if (who.place && !storage.getItem('user_lat')) {
    const { line, city, pincode } = toDelivery(who.place)
    storage.setItem('user_lat', String(who.place.latitude))
    storage.setItem('user_lng', String(who.place.longitude))
    storage.setItem('currentAddress', [line, city, pincode].filter(Boolean).join(', '))
    storage.setItem('location_granted', 'true')
  }
  storage.setItem('user_zone_id', ZONE.id)
  // The page opens with what is known on the phone. The balance follows.
  storage.setItem('userData', JSON.stringify(await profileWith()))
  void profile().then((me) => {
    if (user === who) storage.setItem('userData', JSON.stringify(me))
  })
}

export const placeOfPhone = async () => ({ ...(await phonePoint()), accuracy: 20, source: 'native' })

/* ---------- Kept for a moment, because several pages ask for the same ---------- */

const kept = new Map<string, { at: number; answer: Promise<unknown> }>()
function keep<T>(key: string, load: () => Promise<T>, seconds = 60): Promise<T> {
  const found = kept.get(key)
  if (found && Date.now() - found.at < seconds * 1000) return found.answer as Promise<T>
  const answer = load()
  kept.set(key, { answer, at: Date.now() })
  answer.catch(() => kept.delete(key))
  return answer
}
/** Whether we come to the place the customer chose, and its zone, which can have its own prices. */
const askPlace = async (lat: number, lng: number) => {
  // Without zones the city decides, and only then it has to be found.
  const { serviceCities } = await getConfig()
  const city = serviceCities.length ? (await reverseGeocode(lat, lng)).city : ''
  return api(`${at}/place?latitude=${lat}&longitude=${lng}&city=${encodeURIComponent(city)}`, hsPlaceSchema)
}
const getPlace = async () => {
  const [lat, lng] = [Number(storage.getItem('user_lat')), Number(storage.getItem('user_lng'))]
  return lat && lng ? keep(`place:${lat},${lng}`, () => askPlace(lat, lng)) : undefined
}
const zoneId = () => getPlace().then((place) => place?.zone?.id ?? '', () => '')
/** Kept for each zone, so the prices of the last place never show at the next. */
const priced = async <T extends z.ZodType>(path: string, schema: T): Promise<z.infer<T>> => {
  const zone = await zoneId()
  const url = zone ? `${path}${path.includes('?') ? '&' : '?'}zone=${zone}` : path
  return keep(url, () => api(url, schema))
}
/** Asks up to twice more when the server itself failed, so the first page does not stay empty for one bad moment. */
async function again<T>(ask: () => Promise<T>, left = 2): Promise<T> {
  try {
    return await ask()
  } catch (error) {
    if (left === 0 || !(error instanceof ApiRequestError) || error.status < 500) throw error
    await new Promise<void>((done) => { setTimeout(() => done(), 1200) })
    return again(ask, left - 1)
  }
}
const getHome = () => again(() => priced(`${at}/home`, hsHomeSchema))
const getConfig = () => keep('config', () => again(() => api(`${at}/config`, hsSettingsSchema)))
const getContent = (key: HsContentKey): Promise<Obj> => keep(`content:${key}`, () => again(() => api(`${at}/content/${key}`, hsContentSchema)))
const getCategory = (id: string) => priced(`${at}/categories/${id}`, hsCategoryPageSchema)
const getService = (id: string) => priced(`${at}/services/${id}`, hsServiceSchema)

/** Gives every picture inside a text of the admin its full address. */
const withPictures = (value: unknown): unknown =>
  typeof value === 'string'
    ? value.startsWith('/files/public/') ? picture(value) : value
    : Array.isArray(value)
      ? value.map(withPictures)
      : value && typeof value === 'object'
        ? Object.fromEntries(Object.entries(value).map(([key, inside]) => [key, withPictures(inside)]))
        : value

/* ---------- Catalogue ---------- */

/** Infinity has no zones: one stands for everywhere that is served. */
const ZONE = { id: 'infinity', name: 'Infinity', isActive: true, isComingSoon: false }

const category = (c: HsCategory): Obj => ({
  id: c.id, _id: c.id, title: c.name, slug: c.id, icon: picture(c.image), homeIconUrl: picture(c.image), bannerImage: picture(c.bannerImage),
  description: c.description, badge: c.badge, homeBadge: c.badge, hasSaleBadge: false, showOnHome: true, categoryType: 'service',
  status: c.isComingSoon ? 'coming_soon' : 'active', interestedCount: 0, isInterested: false, isGroupCategory: false, isPainting: false, mappedCategories: [],
})

/** The boxes of the first page, then every category. A category without a box gets one of its own: the page shows boxes only. */
async function categories(): Promise<Obj[]> {
  const all = (await getHome()).categories
  const inside = (id: string) => all.filter((c) => c.parentId === id && (c.serviceCount > 0 || c.isComingSoon))
  const boxes = all.filter((c) => !c.parentId && (c.serviceCount > 0 || c.isComingSoon || inside(c.id).length > 0))
  const groups = boxes.map((c) => {
    const children = inside(c.id)
    return { ...category(c), id: `box-${c.id}`, _id: `box-${c.id}`, isGroupCategory: true, mappedCategories: (children.length ? children : [c]).map(category) }
  })
  return [...groups, ...all.filter((c) => !inside(c.id).length && (c.serviceCount > 0 || c.isComingSoon)).map(category)]
}

const kinds = { consultation: 'image_base', minute: 'minute_base', multi_visit: 'multi_visit', standard: 'package_base' } as const
const variants = (s: HsService) =>
  s.details.options.filter((o) => o.isActive).map((o) => ({
    _id: o.id, id: o.id, title: o.title, category: o.group, extraPrice: rs(o.pricePaise), description: o.description, iconUrl: picture(o.image), isActive: true, gstIncluded: true,
  }))
const workflow = (s: HsService) => ({
  workflowType: s.details.visits.length > 1 ? 'multi_visit' : 'single_visit',
  totalVisits: Math.max(1, s.details.visits.length),
  steps: s.details.visits.map((v, i) => ({ _id: `${i}`, sequence: i + 1, title: v.title, daysAfterPreviousVisit: v.daysAfter, duration: v.minutes })),
})
function service(s: HsService): Obj {
  const isRated = s.ratingCount > 0
  const hasSaving = s.originalPricePaise > s.pricePaise
  return {
    id: s.id, _id: s.id, slug: s.id, categoryId: s.categoryId, subCategoryId: s.groupId ?? 'other', title: s.name, description: s.description,
    icon: picture(s.image), iconUrl: picture(s.image), image: picture(s.image), imageUrl: picture(s.image),
    price: rs(s.pricePaise), basePrice: rs(hasSaving ? s.originalPricePaise : s.pricePaise), discountPrice: hasSaving ? rs(s.pricePaise) : 0, originalPrice: hasSaving ? rs(s.originalPricePaise) : null,
    rating: isRated ? Math.round((s.ratingSum / s.ratingCount) * 10) / 10 : s.details.startRating || null,
    ratingCount: isRated ? String(s.ratingCount) : s.details.startRatingCount, reviewsCount: isRated ? String(s.ratingCount) : s.details.startRatingCount,
    reviewCount: isRated ? String(s.ratingCount) : s.details.startRatingCount,
    features: s.includes, steps: [], type: 'service', serviceType: kinds[s.details.kind], minimumMinutes: s.durationMinutes || 30, durationIntervalMinutes: 10,
    pricePerMinute: rs(s.details.extraTenMinutesPaise), isPriceDisclosed: true, packages: [], serviceGroups: [], variants: variants(s), workflow: workflow(s), codEnabled: true, status: 'active',
  }
}

const banners = async () =>
  (await getHome()).banners.map((b, i) => ({
    _id: b.id, id: b.id, title: b.title, text: b.title, imageUrl: picture(b.image), mobileImageUrl: picture(b.image), mediaType: 'image',
    link: b.categoryId ? `/user/category/${b.categoryId}` : '', targetCategoryId: b.categoryId, slug: b.categoryId, order: i, priority: i, isActive: true,
  }))

async function homeContent(): Promise<Obj> {
  const [content, home, slides] = await Promise.all([getContent('home'), getHome(), banners()])
  const shownBox = (content.sectionOrder as string[] | undefined) ?? ['categories', 'banners', 'popularServices', 'ctaBanner', 'trustItems', 'bottomSection']
  return {
    ...(withPictures(content) as Obj),
    sectionOrder: shownBox,
    banners: slides,
    isBannersVisible: true,
    isCategoriesVisible: true,
    featuredSections: [],
    popularServices: home.popular.map((s) => ({ ...service(s), serviceId: s.id, reviews: `${service(s).reviewsCount || 0} reviews`, discount: null })),
    isPopularServicesVisible: home.popular.length > 0,
  }
}

/* ---------- Addresses: the same as in the other modules ---------- */

type Book = { addresses: (Address & { id: string })[]; addressId: string | null; pickedAt?: string }
const readBook = async (): Promise<Book> => (await readSaved<Book>('addresses').catch(() => undefined)) ?? { addressId: null, addresses: [] }
const toDoor = (a: Address & { id: string }, isDefault: boolean) => ({
  _id: a.id, id: a.id, type: a.label.toLowerCase() || 'home', label: a.label, addressLine1: a.line, addressLine2: '', landmark: a.landmark, city: a.city, state: '', pincode: a.pincode,
  lat: a.location.latitude, lng: a.location.longitude, isDefault,
})
async function saveBook(list: Obj[]) {
  const addresses = list.flatMap((a) => {
    const checked = addressSchema.safeParse({
      label: String(a.label || a.type || 'Home').replace(/^./, (letter) => letter.toUpperCase()),
      line: [a.addressLine2, a.addressLine1].filter(Boolean).join(', ').slice(0, 200),
      landmark: a.landmark ?? '', city: a.city ?? '', pincode: String(a.pincode ?? ''),
      location: { latitude: Number(a.lat), longitude: Number(a.lng) },
    })
    return checked.success ? [{ ...checked.data, id: String(a._id || a.id || newId()) }] : []
  })
  if (addresses.length < list.length) throw refuse('Please give the full address, with its city, 6-digit pincode and place on the map.')
  const preferred = list.findIndex((a) => a.isDefault)
  await phone.setItem('addresses', JSON.stringify({ addresses, addressId: addresses[preferred]?.id ?? addresses[0]?.id ?? null }))
}

const balance = () => keep('wallet', () => api('/wallet', walletSchema), 5)
const profile = async (): Promise<Obj> => profileWith((await balance().catch(() => undefined))?.balancePaise)
async function profileWith(balancePaise = 0): Promise<Obj> {
  const book = await readBook()
  return {
    id: user?.phone, _id: user?.phone, name: user?.name, needsName: false, email: user?.email ?? null, phone: digits(user?.phone ?? ''), isPhoneVerified: true, isEmailVerified: false,
    profilePhoto: user?.photo ?? null, addresses: book.addresses.map((a) => toDoor(a, a.id === book.addressId)), plans: {}, settings: {},
    wallet: { balance: rs(balancePaise), penalty: 0 }, loyaltyPoints: 0, hasPasscode: false,
  }
}

/* ---------- Cart: kept on this phone ---------- */

type Line = Obj & { _id: string; serviceId: string; categoryId: string; title: string; unitPrice: number; price: number; serviceCount: number; categoryTitle: string }
const idIn = (value: unknown): string => (value && typeof value === 'object' ? String((value as Obj)._id ?? (value as Obj).id ?? '') : String(value ?? ''))
const readCart = (): Line[] => JSON.parse(storage.getItem('cart') ?? '[]') as Line[]
const writeCart = (lines: Line[]) => {
  storage.setItem('cart', JSON.stringify(lines))
  return ok(lines)
}
const labelOf = (line: Obj) => String(line.categoryTitle || line.category || 'Other').toLowerCase().trim()

async function addLine(item: Obj) {
  // Some pages do not name the category.
  const named = await getHome().then((home) => home.categories.find((c) => c.id === idIn(item.categoryId))?.name, () => undefined)
  const lines = readCart()
  const unitPrice = Number(item.unitPrice ?? item.price) || 0
  const count = Number(item.serviceCount) || 1
  const same = lines.find((l) => l.title === item.title && l.serviceId === idIn(item.serviceId))
  if (same) {
    const serviceCount = same.serviceCount + count
    return writeCart(lines.map((l) => (l === same ? { ...l, ...item, _id: l._id, id: l._id, serviceId: l.serviceId, categoryId: l.categoryId, unitPrice, serviceCount, price: unitPrice * serviceCount } : l)))
  }
  const _id = newId()
  return writeCart([...lines, { ...item, _id, id: _id, serviceId: idIn(item.serviceId), categoryId: idIn(item.categoryId), title: String(item.title), categoryTitle: named || item.categoryTitle || item.category || 'Service', unitPrice, serviceCount: count, price: unitPrice * count } as Line])
}

/** Lines as Infinity prices them: the service itself, and each chosen option. */
const toItems = async (lines: Line[]) => (await itemsOf(lines)).flat()
async function itemsOf(lines: Line[]) {
  return Promise.all(
    lines.map(async (line) => {
      const s = await getService(line.serviceId)
      const chosen = ((line.selectedVariants ?? []) as Obj[])
        .map((v) => ({ id: idIn(v.variantId ?? v), quantity: Number(v.quantity) || 1 }))
        .filter((v) => s.details.options.some((o) => o.id === v.id))
      const quantity = Math.min(10, line.serviceCount || 1)
      const minutes = Number(/(\d+) Minutes/.exec(String(line.card?.duration ?? ''))?.[1]) || 0
      if (!chosen.length) return [{ serviceId: s.id, quantity, optionIds: [] as string[], withBase: true, minutes }]
      const worth = chosen.reduce((sum, v) => sum + (s.details.options.find((o) => o.id === v.id)?.pricePaise ?? 0) * v.quantity, 0)
      // Some pages add the options to the service, others book the options alone. The price tells which.
      const withBase = s.pricePaise > 0 && paise(line.unitPrice) - worth >= s.pricePaise - 100
      return [
        ...(withBase ? [{ serviceId: s.id, quantity, optionIds: [] as string[], withBase: true, minutes }] : []),
        ...chosen.map((v) => ({ serviceId: s.id, quantity: Math.min(10, quantity * v.quantity), optionIds: [v.id], withBase: false, minutes: 0 })),
      ]
    })
  )
}

/** The lines with what the plan of the customer pays taken off, for the page that shows the bill. */
async function afterPlan(lines: Line[]): Promise<Line[]> {
  const plan = await api(`${at}/my-plan`, hsMyPlanSchema).catch(() => null)
  if (!plan || !lines.length) return lines
  const [items, bill] = [await itemsOf(lines), await quote(lines)]
  let next = 0
  return lines.map((line, i) => {
    // The bill has one row for each item, in the same order.
    const own = bill.items.slice(next, (next += items[i]?.length ?? 0))
    const paidPaise = own.reduce((sum, item) => sum + item.pricePaise * item.planQuantity, 0)
    const price = Math.max(0, line.price - rs(paidPaise))
    return paidPaise ? { ...line, price, unitPrice: price / line.serviceCount } : line
  })
}
const quote = async (lines: Line[], couponCode = '', isInstant = false) => api(`${at}/quote`, hsBillSchema, post({ items: await toItems(lines), couponCode, isInstant, zoneId: (await zoneId()) || null }))

/** The coupon counts for the part of the cart where it takes off the most. */
async function bestCoupon(groups: Line[][], code: string) {
  let best: { index: number; bill: HsBill } | undefined
  let problem: unknown
  for (const [index, lines] of groups.entries()) {
    try {
      const bill = await quote(lines, code)
      if (!best || bill.discountPaise > best.bill.discountPaise) best = { bill, index }
    } catch (error) {
      problem = error
    }
  }
  if (!best) throw problem
  return best
}

/* ---------- Bookings ---------- */

const hourLater = (time: string) => clock(new Date(Date.parse(time) + 3_600_000).toISOString())
const SEARCH_MS = 10 * 60_000

function statusOf(b: HsBooking) {
  if (b.paymentMethod === 'online' && !b.isPaid && b.status === 'created') return 'awaiting_payment'
  // At first the professionals are asked, then an admin looks for one.
  if (b.status === 'created' || b.status === 'confirmed') return Date.now() - Date.parse(b.createdAt) < SEARCH_MS ? 'searching' : 'pending_admin'
  return { assigned: 'confirmed', cancelled_by_admin: 'cancelled', cancelled_by_customer: 'cancelled', completed: 'completed', in_progress: 'in_progress', on_the_way: 'journey_started', work_done: 'work_done' }[b.status]
}

const extrasState = { accepted: 'cash_collected', asked: 'awaiting_customer', none: 'none', refused: 'declined' } as const

async function booking(b: HsBooking): Promise<Obj> {
  const { bill } = b
  const all = await getHome().then((home) => home.categories, () => [])
  const cat = all.find((c) => c.id === bill.items[0]?.categoryId)
  const number = b.id.slice(-6).toUpperCase()
  const total = rs(bill.totalPaise + (b.extrasStatus === 'accepted' ? b.extrasPaise : 0))
  const pro = b.professional && {
    _id: b.professional.id, id: b.professional.id, name: b.professional.name, businessName: b.professional.name, phone: b.professional.phone, profilePhoto: picture(b.professional.photo) || null, rating: null,
  }
  return {
    _id: b.id, id: b.id, bookingNumber: number, shortReference: number, status: statusOf(b), createdAt: b.createdAt, updatedAt: b.createdAt, bookingType: b.isInstant ? 'instant' : 'scheduled', bookingKind: 'normal',
    serviceName: bill.items.map((i) => i.name).join(', '), serviceId: { _id: bill.items[0]?.serviceId, iconUrl: picture(bill.items[0]?.image ?? '') }, categoryId: { _id: cat?.id, title: cat?.name },
    serviceCategory: cat?.name ?? 'Home Service', categoryIcon: picture(cat?.image ?? ''), serviceImage: picture(bill.items[0]?.image ?? ''),
    bookedItems: bill.items.map((i, n) => ({
      _id: `${n}`, serviceId: i.serviceId, categoryTitle: cat?.name, quantity: i.quantity, selectedVariants: i.options.map((title) => ({ title, quantity: 1 })),
      card: { title: [i.name, i.options.join(', ')].filter(Boolean).join(' - '), subtitle: '', price: rs(i.pricePaise * i.quantity), originalPrice: i.originalPricePaise ? rs(i.originalPricePaise * i.quantity) : null, imageUrl: picture(i.image), duration: '' },
    })),
    basePrice: rs(bill.itemsPaise + bill.savingsPaise), discount: rs(bill.savingsPaise), tax: 0, visitingCharges: 0, visitationFee: 0, minCartServiceCharge: rs(bill.visitFeePaise), minCartApplied: bill.visitFeePaise > 0,
    instantMarkupCharged: rs(bill.instantFeePaise), promoCode: bill.couponCode || null, promoDiscountAmount: rs(bill.discountPaise), walletAmountApplied: rs(b.walletPaise), extraChargesTotal: b.extrasStatus === 'accepted' ? rs(b.extrasPaise) : 0,
    totalAmount: rs(bill.totalPaise), finalAmount: total, userPayableAmount: rs(b.duePaise), paymentMethod: b.paymentMethod === 'cash' ? 'pay_at_home' : 'online', paymentStatus: b.isPaid || b.status === 'completed' ? 'success' : 'pending',
    cashCollected: b.status === 'completed' && b.paymentMethod === 'cash',
    address: { type: b.address.label, addressLine1: b.address.line, addressLine2: '', landmark: b.address.landmark, city: b.address.city, state: '', pincode: b.address.pincode, lat: b.address.location.latitude, lng: b.address.location.longitude },
    contactDetails: { name: b.contactName, phone: b.phone }, scheduledDate: b.scheduledAt, scheduledTime: b.isInstant ? 'ASAP' : clock(b.scheduledAt), timeSlot: { start: clock(b.scheduledAt), end: hourLater(b.scheduledAt) },
    // The helper is who comes, so the page shows and calls them.
    vendorId: pro, workerId: b.worker && { name: b.worker.name, phone: b.worker.phone, rating: null, profilePhoto: null, vendorId: pro }, assignedTo: null, arrivalOTP: b.startCode || null, visitOtp: b.startCode || null, customerConfirmationOTP: b.doneCode || null, adminNoOtp: false,
    rating: b.rating, review: b.review, cancellationReason: b.cancelReason, cancelledBy: b.status === 'cancelled_by_admin' ? 'admin' : b.status === 'cancelled_by_customer' ? 'user' : null, location: b.professional?.location ?? null,
    // Work added at the visit is answered where Doormeets asks about the items of its consultant.
    consultantRecommendation: b.extras.length
      ? { items: b.extras.map((e) => ({ name: e.name, price: rs(e.pricePaise), quantity: e.quantity })), itemsTotal: rs(b.extrasPaise), mode: 'order', submittedAt: b.createdAt, note: '', order: { status: extrasState[b.extrasStatus] } }
      : null,
    groupSiblings: [],
  }
}

/** The pages wait for messages about a booking. While one is open it is asked for, and a change is told. */
type Watcher = (booking: Obj) => void
const watchers = new Set<Watcher>()
const last = new Map<string, string>()
let timer: ReturnType<typeof setInterval> | undefined
const noteOf = (b: HsBooking) => JSON.stringify([b.status, b.isPaid, b.extrasStatus, b.professional, b.scheduledAt])
const see = (list: HsBooking[]) => {
  const changed = list.filter((b) => last.has(b.id) && last.get(b.id) !== noteOf(b))
  for (const b of list) last.set(b.id, noteOf(b))
  return changed
}
const isLive = (b: HsBooking) => b.status !== 'completed' && !b.status.startsWith('cancelled')
let hasLive = false
export function onBookingChange(watcher: Watcher) {
  watchers.add(watcher)
  timer ??= setInterval(() => {
    if (!hasLive) return
    void api(`${at}/bookings`, hsBookingsSchema).then(async (list) => {
      hasLive = list.some(isLive)
      for (const b of see(list)) {
        const seen = await booking(b)
        watchers.forEach((tell) => tell(seen))
      }
    }).catch(() => {})
  }, 10_000)
  return () => {
    watchers.delete(watcher)
    if (watchers.size) return
    clearInterval(timer)
    timer = undefined
  }
}
async function allBookings() {
  const list = await api(`${at}/bookings`, hsBookingsSchema)
  see(list)
  hasLive = list.some(isLive)
  return list
}
async function changed(answer: Promise<HsBooking>) {
  const b = await answer
  last.set(b.id, noteOf(b))
  hasLive ||= isLive(b)
  kept.delete('wallet')
  return ok(await booking(b))
}


async function book(body: Obj) {
  const wanted = new Set(((body.bookedItems ?? []) as Obj[]).map((i) => String(idIn(i.serviceId))))
  const lines = readCart().filter((l) => !wanted.size || wanted.has(l.serviceId))
  if (!lines.length) throw refuse('Your cart is empty.')
  const isInstant = body.bookingType === 'instant'
  const to = body.address as Obj
  if (Number(to?.lat) && Number(to?.lng)) {
    // The visit can be in another zone than the one that was looked at. Its prices count.
    storage.setItem('user_lat', String(to.lat))
    storage.setItem('user_lng', String(to.lng))
    const place = await getPlace()
    if (place && (!place.isServed || place.isPaused)) throw refuse(place.message)
  }
  const groups = byCategory(lines)
  const code = String(body.promoCode || body.voucherCode || '').toUpperCase()
  const best = code ? await bestCoupon(groups, code) : undefined
  const bills = await Promise.all(groups.map((g, i) => quote(g, best?.index === i ? code : '', isInstant)))
  // What the page showed for the services has to be what is booked.
  const shown = lines.reduce((sum, l) => sum + paise(l.price), 0)
  if (Math.abs(shown - bills.reduce((sum, b) => sum + b.itemsPaise, 0)) > 100) {
    writeCart(await Promise.all(lines.map(repriced)))
    kept.clear()
    throw refuse('A price has changed. Please check your cart again.')
  }
  const a = body.address as Obj
  const contact = (body.contactDetails ?? {}) as Obj
  const checked = addressSchema.safeParse({
    label: 'Home', line: [a.addressLine2, a.addressLine1].filter(Boolean).join(', ').slice(0, 200), landmark: a.landmark ?? '',
    ...(await cityOf(a)), location: { latitude: Number(a.lat), longitude: Number(a.lng) },
  })
  if (!checked.success) throw refuse('Please choose an address with its city and pincode.')
  const scheduledAt = isInstant ? new Date().toISOString() : timeOn(body.scheduledDate, body.timeSlot?.start ?? body.scheduledTime)
  let fromBalance = body.applyWallet ? paise(body.walletAmountRequested) : 0
  const done: HsBooking[] = []
  for (const [i, bill] of bills.entries()) {
    const walletPaise = Math.min(fromBalance, bill.totalPaise)
    fromBalance -= walletPaise
    const request = {
      items: await toItems(groups[i] ?? []), couponCode: bill.couponCode, isInstant, address: checked.data, zoneId: null, contactName: contact.name || user?.name || 'Customer', scheduledAt,
      paymentMethod: body.paymentMethod === 'pay_at_home' ? 'cash' : 'online', note: [body.notes, body.userGstNumber && `GSTIN ${body.userGstNumber}`].filter(Boolean).join(' · ').slice(0, 300), walletPaise, expectedTotalPaise: bill.totalPaise,
    }
    done.push(await api(`${at}/bookings`, hsBookingSchema, post(request, { 'Idempotency-Key': attemptOf(request) })))
  }
  see(done)
  hasLive = true
  kept.delete('wallet')
  const booked = await Promise.all(done.map(booking))
  const bookingGroupId = booked.length > 1 ? done.map((b) => b.id).join('+') : null
  return { success: true, message: 'Booked', data: booked[0], bookings: booked, bookingGroupId, noVendorsFound: false }
}
// A lost answer is asked for again with the same key, so nothing is booked twice.
const attempts = new Map<string, { key: string; at: number }>()
function attemptOf(request: unknown) {
  const of = JSON.stringify({ ...(request as Obj), scheduledAt: undefined })
  const found = attempts.get(of)
  if (found && Date.now() - found.at < 120_000) return found.key
  const key = newId()
  attempts.set(of, { at: Date.now(), key })
  return key
}
const repriced = async (line: Line): Promise<Line> => {
  const bill = await quote([line]).catch(() => undefined)
  return bill ? { ...line, price: rs(bill.itemsPaise), unitPrice: rs(bill.itemsPaise) / line.serviceCount } : line
}
/** The pages guess the city from the words of the address and often take the area for it. The map knows it. */
async function cityOf(a: Obj) {
  const place = await reverseGeocode(Number(a.lat), Number(a.lng)).catch(() => undefined)
  const typed = String(a.pincode ?? '')
  const guess = a.city && a.city !== 'City' && a.city !== ZONE.name ? String(a.city) : ''
  const found = /\b[1-9]\d{5}\b/.exec(String(a.addressLine1 ?? ''))?.[0]
  return { city: place?.city || guess, pincode: (/^[1-9]\d{5}$/.test(typed) && typed !== '123456' ? typed : '') || found || place?.pincode || '' }
}

/* ---------- Money ---------- */

/** One booking is paid itself. Several are paid by adding their sum to the balance and paying them from it. */
const groupsToPay = new Map<string, string[]>()
async function startPayment(body: Obj) {
  const ids = String(body.bookingGroupId || '').split('+').filter(Boolean)
  if (ids.length < 2) {
    const bookingId = ids[0] ?? String(body.bookingId)
    const start = await api('/payments', paymentStartSchema, post({ orderId: bookingId }))
    return ok({ orderId: start.providerOrderId, amount: rs(start.amountPaise), currency: 'INR', key: start.keyId, bookingId })
  }
  const open = (await allBookings()).filter((b) => ids.includes(b.id) && !b.isPaid)
  const start = await api('/payments/top-up', paymentStartSchema, post({ amountPaise: open.reduce((sum, b) => sum + b.duePaise, 0) }))
  groupsToPay.set(start.providerOrderId, open.map((b) => b.id))
  return ok({ orderId: start.providerOrderId, amount: rs(start.amountPaise), currency: 'INR', key: start.keyId, bookingId: ids[0], bookingGroupId: body.bookingGroupId, bookingCount: ids.length })
}
async function confirmPayment(body: Obj) {
  await api('/payments/confirm', z.null(), post({ providerOrderId: body.razorpay_order_id, providerPaymentId: body.razorpay_payment_id, signature: body.razorpay_signature }))
  for (const orderId of groupsToPay.get(body.razorpay_order_id) ?? []) await api('/payments/wallet', z.null(), post({ orderId }))
  kept.delete('wallet')
  return ok(null)
}
const kindNames: Record<string, string> = {
  'home-services.plan': 'Plan', 'home-services.voucher': 'Gift voucher',
  'home-services.friend': 'Welcome reward', 'home-services.referrer': 'Referral reward', 'home-services.reward': 'Booking reward', payment: 'Payment', refund: 'Refund', topup: 'Money added',
}

/* ---------- Help ---------- */

const ticket = (t: z.infer<typeof supportTicketDetailSchema>) => ({
  _id: t.id, ticketNumber: t.number, subject: t.subject, category: t.topic || 'service_issue', status: t.status, priority: 'medium', createdAt: t.createdAt, updatedAt: t.lastMessageAt,
  messages: t.messages.map((m) => ({ _id: m.id, sender: m.authorKind === 'staff' ? 'admin' : 'user', message: m.body, createdAt: m.createdAt })),
})
const ticketOf = (id: string) => api(`/support/tickets/${id}`, supportTicketDetailSchema)

async function settingsForPages(): Promise<Obj> {
  const [s, about, cancellation, privacy, terms] = await Promise.all([getConfig(), getContent('about'), getContent('cancellation'), getContent('privacy'), getContent('terms')])
  return {
    aboutPageConfig: withPictures(about), cancellationPageConfig: withPictures(cancellation), privacyPolicy: privacy.text || undefined, termsAndConditions: terms.text || undefined, supportPhone: s.supportPhone, supportWhatsapp: s.supportWhatsapp, supportEmail: s.supportEmail,
    isOnlinePaymentEnabled: s.onlineEnabled, cancellationPenalty: 0, companyName: 'Infinity', ...checkoutSettings(s),
  }
}
const checkoutSettings = (s: HsSettings) => ({
  isInstantBookingEnabled: s.instantEnabled, instantBookingMarkup: rs(s.instantFeePaise), // The page tells it as the notice a visit needs.
  instantBookingWindowHours: s.instantEnabled ? s.instantHours : Math.ceil(s.leadMinutes / 60), // The page also offers the end itself, so the last visit starts one slot before closing.
  slotsStartTime: amPm(s.openHour * 60), slotsEndTime: amPm(s.closeHour * 60 - s.slotMinutes), slotIntervalGap: s.slotMinutes,
  maxWalletUsagePercentage: s.maxWalletPercent, loyaltyPointsRedemptionRate: 1, serviceGstPercentage: 18, visitedCharges: 0, waveDuration: 60, maxSearchTime: 5, showArrivalTime: true, codAdvancePercentage: 0,
})
/** Below this a category pays for the visit. Without a limit it always does. */
const minCart = (s: HsSettings) => ({ minCartAmount: s.visitFeePaise ? (s.freeVisitFromPaise ? rs(s.freeVisitFromPaise) : 1e9) : 0, minCartServiceCharge: rs(s.visitFeePaise) })

/* ---------- Answers ---------- */

const ok = (data: unknown): Obj => ({ success: true, data })
/** An error as the pages read it. */
const refuse = (message: string, status = 400) => Object.assign(new Error(message), { response: { data: { message, success: false }, status } })
const empty = () => ok([])

type Call = { query: URLSearchParams; body: Obj; id: string; rest: string[] }
/** Method and path, with ":id" for one part. The first that fits answers. */
const routes: [string, (call: Call) => Promise<Obj> | Obj][] = [
  // What is offered
  ['GET /public/categories', async () => ({ success: true, outsideZone: false, isComingSoonMode: false, categories: await categories() })],
  ['GET /public/home-data', async () => ({ success: true, categories: await categories(), homeContent: await homeContent() })],
  ['GET /public/home-content', async () => ({ success: true, homeContent: await homeContent() })],
  ['GET /public/banners/active', async () => ok(await banners())],
  ['GET /public/image-boxes/active', empty],
  ['GET /public/subcategories', async ({ query }) => {
    const page = await getCategory(query.get('categoryId') ?? '')
    return { success: true, subCategories: page.groups.filter((g) => page.services.some((s) => s.groupId === g.id)).map((g) => ({ id: g.id, _id: g.id, title: g.name, slug: g.id, iconUrl: picture(g.image || (page.services.find((s) => s.groupId === g.id)?.image ?? '')), imageUrl: '', description: '' })) }
  }],
  ['GET /public/services', async ({ query }) => {
    const text = (query.get('search') ?? query.get('q') ?? '').trim()
    const id = query.get('categoryId')
    const list = text.length > 1 ? await priced(`${at}/search?q=${encodeURIComponent(text)}`, hsServicesSchema) : id ? (await getCategory(id)).services : (await getHome()).popular
    return { success: true, services: list.map(service) }
  }],
  ['GET /public/services/:id/dynamic-details', async ({ id }) => {
    const s = await getService(id)
    return {
      success: true, service: service(s), fields: [], pricingRules: [], workflow: workflow(s), variants: variants(s),
      pageBlocks: s.details.blocks.map((b, i) => ({ _id: `${i}`, blockType: b.type, order: i, isVisible: true, data: withPictures(b.data) })),
    }
  }],
  ['GET /public/services/:id', async ({ id }) => ({ success: true, service: service(await getService(id)) })],
  ['GET /public/brands', () => ({ success: true, brands: [] })],
  ['GET /public/plans', async () => {
    const [plans, mine, wallet] = await Promise.all([api(`${at}/plans`, hsPlansSchema), api(`${at}/my-plan`, hsMyPlanSchema), balance()])
    return ok({
      balance: rs(wallet.balancePaise),
      mine: mine && { ...mine, endsAt: new Date(mine.endsAt).toDateString() },
      plans: plans.map((p) => ({ id: p.id, name: p.name, tagline: p.tagline, description: p.description, price: rs(p.pricePaise), days: p.days, usesEach: p.usesEach, freeVisits: p.freeVisits, services: p.services })),
    })
  }],
  ['POST /users/plans/:id/buy', async ({ id }) => {
    const mine = await api(`${at}/plans/${id}/buy`, hsMyPlanSchema, post())
    kept.delete('wallet')
    return ok(mine)
  }],
  ['POST /public/categories/:id/interested', () => ({ success: true, message: 'We will tell you here when it starts.' })],
  ['GET /public/config', async () => ({ success: true, settings: await settingsForPages() })],
  ['GET /public/help-categories', async () => ({ success: true, categories: (withPictures((await getContent('help')).categories ?? []) as Obj[]).map((c, i) => ({ _id: `${i}`, ...c })) })],
  ['GET /public/time', () => ok({ now: new Date().toISOString() })],
  ['GET /public/interior-storefront', async () => {
    const { pages, ...front } = await getContent('interior')
    void pages
    return ok(withPictures(front))
  }],
  ['GET /public/interior/master-products', empty],
  ['GET /public/consultant-page', async ({ query }) => {
    const id = query.get('categoryId') ?? ''
    const [content, page] = await Promise.all([getContent('interior'), getCategory(id)])
    // Only these categories open as a page of ideas with a visit; the others show their services.
    if (!content.pages?.[id]) return ok(null)
    const found = withPictures(content.pages[id]) as Obj
    const visit = page.services.find((s) => s.details.kind === 'consultation')
    return ok({ ...found, consultation: { available: Boolean(visit), fee: visit ? rs(visit.pricePaise) : 0, hasConsultant: false, serviceId: visit?.id } })
  }],

  // Where
  ['GET /public/cities', async () => {
    const { serviceCities } = await getConfig()
    return { success: true, cities: (serviceCities.length ? serviceCities : [ZONE.name]).map((name, i) => ({ _id: name, id: name, name, isDefault: i === 0, slug: name.toLowerCase() })) }
  }],
  ['GET /public/zones/payment-options', async () => {
    const [s, place] = await Promise.all([getConfig(), getPlace().catch(() => undefined)])
    return { success: true, codEnabled: s.cashEnabled && (place?.zone?.cashEnabled ?? true), onlinePaymentEnabled: s.onlineEnabled && (place?.zone?.onlineEnabled ?? true) }
  }],
  ['GET /public/zones/resolve', async ({ query }) => {
    const [lat, lng] = [Number(query.get('lat')), Number(query.get('lng'))]
    const place = lat && lng ? await askPlace(lat, lng) : undefined
    if (place && !place.isServed) return { success: true, matched: place.isComingSoon, isComingSoon: place.isComingSoon, zone: place.isComingSoon ? { ...ZONE, name: place.zone?.name, isComingSoon: true } : null, nearestZone: null, message: place.message }
    return { success: true, matched: true, isComingSoon: false, isOrderingPaused: place?.isPaused ?? false, pausedMessage: place?.message ?? '', zone: ZONE }
  }],

  // Cart
  ['GET /users/cart', () => ok(readCart())],
  ['POST /users/cart', ({ body }) => addLine(body)],
  ['DELETE /users/cart/category/:id', ({ id }) => writeCart(readCart().filter((l) => labelOf(l) !== id.toLowerCase().trim()))],
  ['DELETE /users/cart/service/:id', ({ id }) => writeCart(readCart().filter((l) => l.serviceId !== id))],
  ['PUT /users/cart/:id', ({ body, id }) => {
    const serviceCount = Math.min(10, Number(body.serviceCount) || 1)
    return writeCart(readCart().map((l) => (l._id === id ? { ...l, price: l.unitPrice * serviceCount, serviceCount } : l)))
  }],
  ['DELETE /users/cart/:id', ({ id }) => writeCart(readCart().filter((l) => l._id !== id))],
  ['DELETE /users/cart', () => writeCart([])],
  ['GET /users/checkout-data', async () => {
    const [me, s, lines, plan] = await Promise.all([profile(), getConfig(), afterPlan(readCart()), api(`${at}/my-plan`, hsMyPlanSchema).catch(() => null)])
    const visits = plan?.freeVisits ? { minCartAmount: 0, minCartServiceCharge: 0 } : minCart(s)
    const cartItems = lines.map((l) => ({
      ...l, serviceId: { _id: l.serviceId, title: l.title, codAdvanceAmount: 0, codEnabled: true, packages: [] }, categoryId: { _id: l.categoryId, title: l.categoryTitle, ...visits },
    }))
    return { success: true, user: me, cartItems, settings: checkoutSettings(s) }
  }],
  ['GET /public/promos', async () =>
    ok((await api(`${at}/coupons`, hsCouponsSchema)).map((c) => ({
      _id: c.id, code: c.code, title: c.title || c.code, description: c.title, discountType: c.percent ? 'percentage' : 'flat', discountValue: c.percent || rs(c.flatPaise), maxDiscount: c.maxDiscountPaise ? rs(c.maxDiscountPaise) : null,
      minOrderValue: rs(c.minItemsPaise), minBookingAmount: rs(c.minItemsPaise), expiryDate: c.expiresAt, validTill: c.expiresAt, isActive: true,
    })))],
  ['POST /public/promos/apply', async ({ body }) => {
    const code = String(body.code ?? '').toUpperCase()
    const { bill } = await bestCoupon(byCategory(readCart()), code)
    return { success: true, message: 'Coupon applied!', data: { code, discountAmount: rs(bill.discountPaise) } }
  }],
  ['POST /public/vouchers/redeem', async ({ body }) => {
    const { amountPaise } = await api(`${at}/vouchers/redeem`, z.object({ amountPaise: z.number() }), post({ code: String(body.code ?? '').trim() }))
    kept.delete('wallet')
    return { success: true, message: `₹${rs(amountPaise)} added to your wallet.`, data: { type: 'wallet', value: rs(amountPaise) } }
  }],

  // Bookings
  ['POST /users/bookings/slot-availability', async ({ body }) => {
    const [free, s] = await Promise.all([api(`${at}/slots`, hsSlotsSchema), getConfig()])
    const day = new Date(body.date).toDateString()
    const open = new Set(free.days.flatMap((d) => d.times).filter((t) => new Date(t).toDateString() === day).map(clock))
    const slots = []
    for (let m = s.openHour * 60; m + s.slotMinutes <= s.closeHour * 60; m += s.slotMinutes) {
      const name = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`
      slots.push({ start: name(m), end: name(m + s.slotMinutes), available: open.has(name(m)), freeVendorCount: open.has(name(m)) ? 1 : 0 })
    }
    return ok({ zoneResolved: true, hasEligibleVendors: true, totalVendors: 1, slots })
  }],
  ['POST /users/bookings/group', ({ body }) => book(body)],
  ['POST /users/bookings', ({ body }) => book(body)],
  ['GET /users/bookings/ratings', async () => {
    const rated = await Promise.all((await allBookings()).filter((b) => b.rating !== null).map(booking))
    return { ...ok(rated.map((b) => ({ ...b, reviewedAt: b.scheduledDate }))), pagination: { limit: 100, page: 1, pages: 1, total: rated.length } }
  }],
  ['GET /users/bookings/past-services', async () => {
    const done = (await allBookings()).filter((b) => b.status === 'completed').flatMap((b) => b.bill.items)
    const ids = [...new Set(done.map((i) => i.serviceId))].slice(0, 8)
    const found = await Promise.all(ids.map((id) => getService(id).catch(() => undefined)))
    return ok(found.flatMap((s) => (s ? [service(s)] : [])))
  }],
  ['GET /users/bookings', async ({ query }) => {
    const wanted = (query.get('status') ?? '').split(',').filter(Boolean)
    const list = (await Promise.all((await allBookings()).map(booking))).filter((b) => !wanted.length || wanted.includes(b.status) || (wanted.includes('pending_admin') && ['searching', 'awaiting_payment'].includes(b.status)))
    return { ...ok(list), pagination: { limit: 100, page: 1, pages: 1, total: list.length } }
  }],
  ['GET /users/bookings/:id/revisit-eligibility', () => ({ success: true, eligible: false, message: 'Please raise a support ticket for a revisit.' })],
  ['GET /users/bookings/:id/revisit-slots', () => ok({ slots: [] })],
  ['GET /users/bookings/:id', ({ id }) => changed(api(`${at}/bookings/${id}`, hsBookingSchema))],
  ['POST /users/bookings/:id/cancel', ({ body, id }) => changed(api(`${at}/bookings/${id}/cancel`, hsBookingSchema, post({ reason: String(body.cancellationReason ?? body.reason ?? '').slice(0, 200) })))],
  ['PUT /users/bookings/:id/reschedule', ({ body, id }) => changed(api(`${at}/bookings/${id}/reschedule`, hsBookingSchema, post({ scheduledAt: timeOn(body.scheduledDate, body.timeSlot?.start ?? body.scheduledTime) })))],
  ['POST /users/bookings/:id/review', ({ body, id }) => changed(api(`${at}/bookings/${id}/review`, hsBookingSchema, post({ rating: Number(body.rating), review: String(body.review ?? '').slice(0, 500) })))],
  ['POST /users/bookings/:id/order-recommended-products', async ({ body, id }) => {
    const accept = body.action === 'confirm'
    const answer = await changed(api(`${at}/bookings/${id}/extras`, hsBookingSchema, post({ accept })))
    return { ...answer, message: accept ? 'Accepted. Please pay it at the visit.' : 'Declined.' }
  }],
  ['GET /bids/:id', () => ({ success: true, bids: [], data: [] })],
  ['POST /call-masking/bookings/:id/call', () => ({ success: true, maskingEnabled: false })],

  // Money
  ['GET /payments/online-status', async () => ({ success: true, onlinePaymentDisabled: !(await getConfig()).onlineEnabled })],
  ['POST /payments/create-order', ({ body }) => startPayment(body)],
  ['POST /payments/verify', ({ body }) => confirmPayment(body)],
  ['POST /payments/wallet', async ({ body }) => ok(await api('/payments/wallet', z.null(), post({ orderId: body.bookingId })))],
  ['POST /payments/pay-at-home', () => ({ success: true, message: 'You can pay at the visit.' })],
  ['GET /payments/history', async () => ok((await allBookings()).filter((b) => b.isPaid || b.status === 'completed').map((b) => ({ _id: b.id, amount: rs(b.bill.totalPaise), status: 'success', createdAt: b.createdAt })))],
  ['GET /user/wallet/balance', async () => ok({ balance: rs((await balance()).balancePaise), loyaltyPoints: 0 })],
  ['GET /user/wallet/transactions', async ({ query }) => {
    const { entries } = await balance()
    const [page, limit] = [Number(query.get('page')) || 1, Number(query.get('limit')) || 20]
    return {
      ...ok(entries.slice((page - 1) * limit, page * limit).map((e) => ({
        _id: e.id, type: e.amountPaise < 0 ? 'debit' : 'credit', amount: rs(Math.abs(e.amountPaise)), description: e.note || kindNames[e.kind] || 'Infinity', title: kindNames[e.kind] ?? 'Infinity', status: 'completed', createdAt: e.createdAt, date: e.createdAt,
      }))),
      pagination: { limit, page, pages: Math.ceil(entries.length / limit), total: entries.length },
    }
  }],
  ['POST /user/wallet/add-money', async ({ body }) => {
    const start = await api('/payments/top-up', paymentStartSchema, post({ amountPaise: paise(body.amount) }))
    return ok({ orderId: start.providerOrderId, amount: rs(start.amountPaise), currency: 'INR', key: start.keyId })
  }],
  ['POST /user/wallet/verify-topup', ({ body }) => confirmPayment(body)],

  // The customer
  ['GET /users/profile/referral/details', async () => {
    const r: HsRewards = await api(`${at}/rewards`, hsRewardsSchema)
    return { success: true, referralCode: r.code, referrerReward: rs(r.referrerBonusPaise), refereeReward: rs(r.friendBonusPaise), successfulReferrals: r.friendsJoined, totalEarnings: rs(r.earnedPaise), canUseCode: r.canUseCode }
  }],
  ['POST /users/profile/referral/use', async ({ body }) => {
    await api(`${at}/rewards/referral`, z.unknown(), post({ code: String(body.code ?? '').trim() }))
    return { success: true, message: 'Code saved' }
  }],
  ['POST /users/profile/location', () => ({ success: true })],
  ['GET /users/profile', async () => ({ success: true, user: await profile() })],
  ['PUT /users/profile', async ({ body }) => {
    if (Array.isArray(body.addresses)) await saveBook(body.addresses as Obj[])
    if (typeof body.name === 'string' && body.name.trim() && body.name !== user?.name) {
      const account = await api('/accounts/me', accountSchema, { body: { name: body.name.trim() }, method: 'PATCH' })
      if (user) user = { ...user, name: account.name ?? user.name }
    }
    return { success: true, message: 'Saved', user: await profile() }
  }],
  ['DELETE /users/profile', () => { throw refuse('Please ask support to delete your account.') }],
  ['GET /notifications/user', async ({ query }) => {
    const seen = new Set(JSON.parse(storage.getItem('readNotices') ?? '[]') as string[])
    const gone = new Set(JSON.parse(storage.getItem('goneNotices') ?? '[]') as string[])
    const all = (await api(`${at}/notifications`, hsNotificationsSchema)).filter((n) => !gone.has(n.id))
      .map((n) => ({ _id: n.id, title: n.title, message: n.body, type: n.bookingId ? 'booking_update' : 'general', isRead: seen.has(n.id), createdAt: n.createdAt, relatedId: n.bookingId, relatedType: n.bookingId ? 'booking' : null, bookingId: n.bookingId }))
    const unreadCount = all.filter((n) => !n.isRead).length
    return { ...ok(query.get('isRead') === 'false' ? all.filter((n) => !n.isRead) : all), unreadCount, pagination: { limit: 50, page: 1, pages: 1, total: all.length } }
  }],
  ['PUT /notifications/read-all', async () => markNotices('readNotices', (await api(`${at}/notifications`, hsNotificationsSchema)).map((n) => n.id))],
  ['PUT /notifications/:id/read', ({ id }) => markNotices('readNotices', [id])],
  ['DELETE /notifications/delete-all', async () => markNotices('goneNotices', (await api(`${at}/notifications`, hsNotificationsSchema)).map((n) => n.id))],
  ['DELETE /notifications/:id', ({ id }) => markNotices('goneNotices', [id])],
  ['GET /user/support/tickets', async () => {
    const list = await api('/support/tickets?module=home-services&limit=20', z.array(supportTicketSchema))
    return ok((await Promise.all(list.map((t) => ticketOf(t.id)))).map(ticket))
  }],
  ['POST /user/support/tickets', async ({ body }) => {
    const words = String(body.message ?? '').trim()
    if (words.length < 10) throw refuse('Please describe the problem in a few more words.')
    const orderId = z.uuid().safeParse(body.bookingId)
    const made = await api('/support/tickets', supportTicketDetailSchema, post({
      module: 'home-services', message: words.slice(0, 2000), subject: (String(body.subject ?? '').trim() || 'Help with Home Service').slice(0, 120), topic: String(body.category ?? '').slice(0, 40), ...(orderId.success ? { orderId: orderId.data } : {}),
    }))
    return { success: true, message: 'Sent', data: ticket(made), ticket: ticket(made) }
  }],
  ['POST /user/support/tickets/:id/reply', async ({ body, id }) => ({ success: true, ticket: ticket(await api(`/support/tickets/${id}/messages`, supportTicketDetailSchema, post({ body: String(body.message ?? '').trim() }))) })],
  ['POST /users/sos', async ({ body }) => {
    await api(`${at}/sos`, z.null(), post({ location: body.lat ? { latitude: Number(body.lat), longitude: Number(body.lng) } : null }))
    return { success: true, message: 'Our team was told.' }
  }],
  // No painting in Infinity
  ['GET /users/painting-consultations/my-requests', empty],
  ['GET /users/painting-jobs', empty],
  ['GET /public/painting/survey-target', () => ok(null)],
]

function markNotices(key: string, ids: string[]) {
  const before = JSON.parse(storage.getItem(key) ?? '[]') as string[]
  storage.setItem(key, JSON.stringify([...new Set([...ids, ...before])].slice(0, 300)))
  return ok(null)
}

const table = routes.map(([name, run]) => {
  const [method = '', path = ''] = name.split(' ')
  return { method, parts: path.split('/'), run }
})

export async function request(method: string, url: string, body?: unknown): Promise<{ data: Obj; status: number }> {
  const [path = '', search = ''] = url.split('?')
  const parts = path.replace(/\/+$/, '').split('/')
  const route = table.find((r) => r.method === method && r.parts.length === parts.length && r.parts.every((p, i) => p.startsWith(':') || p === parts[i]))
  if (!route) {
    // A part of Doormeets that Infinity does not have. The page then shows its empty state.
    if (__DEV__) console.warn(`[home-services] nothing answers ${method} ${path}`)
    if (method === 'GET') return { data: { ...empty(), brands: [], bids: [] }, status: 200 }
    throw refuse('This is not available in Infinity yet.', 404)
  }
  const id = decodeURIComponent(parts[route.parts.findIndex((p) => p.startsWith(':'))] ?? '')
  try {
    const data = await route.run({ body: (body ?? {}) as Obj, id, query: new URLSearchParams(search), rest: parts })
    return { data, status: 200 }
  } catch (error) {
    if (error instanceof ApiRequestError) throw refuse(Object.values(error.fieldErrors ?? {})[0] ?? error.message, error.status)
    if (__DEV__) console.warn(`[home-services] ${method} ${path}`, error)
    throw error && typeof error === 'object' && 'response' in error ? error : refuse(error instanceof Error ? error.message : 'Something went wrong. Please try again.', 500)
  }
}

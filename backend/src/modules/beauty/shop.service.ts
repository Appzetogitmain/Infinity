import type { CourseDto, CourseInput, MarketDto, PlanDto, PlanInput, ProductDto, ProductInput, SaleKind, SalonDto, ServiceDto, ShopDto, ShopItemDto } from '@contracts/beauty'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { dateOf } from '@/core/booking/hours'
import type { BeautyCourse, BeautyPlan, BeautyProduct, BeautyService, Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { medicalWord } from './rules'
import { getSettings } from './settings.service'

type Tx = Prisma.TransactionClient
const day = (date: Date) => date.toISOString().slice(0, 10)

/* ---------- What the apps see ---------- */

/** The sessions of a plan with today's name and price of each service. Undefined for one that is gone. */
export function pricedSessions(sessions: PlanInput['sessions'], services: Pick<BeautyService, 'id' | 'name' | 'options'>[]) {
  return sessions.map((session) => {
    const service = services.find(({ id }) => id === session.serviceId)
    const option = (service?.options as ServiceDto['options'] | undefined)?.find(({ id }) => id === session.optionId)
    return { ...session, name: service?.name ?? '', option: option?.label ?? '', pricePaise: option?.pricePaise }
  })
}

const toPlan = (row: BeautyPlan, services: BeautyService[]): PlanDto => {
  const sessions = pricedSessions(row.sessions as PlanInput['sessions'], services)
  return {
    id: row.id, salonId: row.salonId, name: row.name, description: row.description, image: row.image, isActive: row.isActive,
    kind: row.kind as PlanDto['kind'], pricePaise: row.pricePaise, validDays: row.validDays, discountBps: row.discountBps,
    sessions: sessions.map(({ serviceId, optionId, count, name, option }) => ({ serviceId, optionId, count, name, option })),
    worthPaise: sessions.reduce((sum, { count, pricePaise }) => sum + count * (pricePaise ?? 0), 0),
  }
}
const toProduct = (row: BeautyProduct): ProductDto => ({
  id: row.id, salonId: row.salonId, name: row.name, description: row.description, image: row.image, isActive: row.isActive,
  brand: row.brand, size: row.size, pricePaise: row.pricePaise, stock: row.stock,
})
const toCourse = (row: BeautyCourse, taken: number): CourseDto => ({
  id: row.id, salonId: row.salonId, name: row.name, description: row.description, image: row.image, isActive: row.isActive,
  startDate: day(row.startDate), endDate: day(row.endDate), timing: row.timing, certificate: row.certificate, seats: row.seats,
  seatsLeft: Math.max(0, row.seats - taken), pricePaise: row.pricePaise, freeCancelDays: row.freeCancelDays,
})

/** Seats that are paid for, or held while somebody pays. */
export const seatsTaken = (courseId: string, client: Tx = db) =>
  client.beautySale.count({
    where: { kind: 'course', itemId: courseId, order: { status: { in: ['awaiting_payment', 'enrolled', 'completed'] } } },
  })

async function shop(salonId: string | { in: string[] }, isPublic: boolean): Promise<Omit<ShopDto, 'delivery'>> {
  const where = { salonId, ...(isPublic ? { isActive: true } : {}) }
  const today = new Date(dateOf(new Date()))
  const [plans, products, courses, services] = await Promise.all([
    db.beautyPlan.findMany({ where, orderBy: { pricePaise: 'asc' } }),
    db.beautyProduct.findMany({ where, orderBy: { name: 'asc' } }),
    db.beautyCourse.findMany({ where: { ...where, ...(isPublic ? { startDate: { gte: today } } : {}) }, orderBy: { startDate: 'asc' } }),
    db.beautyService.findMany({ where: { salonId, isActive: true } }),
  ])
  const all = plans.map((row) => toPlan(row, services))
  return {
    // Nobody can buy visits of a service that is no longer offered.
    plans: isPublic ? all.filter(({ sessions }) => sessions.every(({ name, option }) => name && option)) : all,
    products: products.map(toProduct),
    courses: await Promise.all(courses.map(async (row) => toCourse(row, await seatsTaken(row.id)))),
  }
}

export async function publicShop(salonId: string): Promise<ShopDto> {
  const salon = await db.beautySalon.findFirst({ where: { id: salonId, status: 'approved', isActive: true } })
  if (!salon) throw ApiError.notFound('Salon')
  const [items, { deliveryFeePaise, deliveryKm }] = await Promise.all([shop(salonId, true), getSettings()])
  const location = { latitude: salon.latitude, longitude: salon.longitude }
  return { ...items, delivery: deliveryKm ? { feePaise: deliveryFeePaise, radiusKm: deliveryKm, location } : null }
}

const NEAREST = 60
/** What the nearest of these salons sell. They come sorted, and everything keeps their order. */
export async function market(salons: SalonDto[]): Promise<MarketDto> {
  const near = salons.slice(0, NEAREST)
  const { plans, products, courses } = await shop({ in: near.map(({ id }) => id) }, true)
  const place = new Map(near.map(({ id }, i) => [id, i]))
  const sorted = <T extends { salonId: string }>(list: T[]) => list.sort((a, b) => place.get(a.salonId)! - place.get(b.salonId)!)
  return {
    salons: near.map(({ id, name, area, city, distanceKm }) => ({ id, name, area: area || city, distanceKm })),
    plans: sorted(plans),
    // What is sold out comes last.
    products: sorted(products).sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0)),
    courses: sorted(courses),
    delivery: null,
  }
}
export const ownShop = async (salonId: string): Promise<ShopDto> => ({ ...(await shop(salonId, false)), delivery: null })

/* ---------- Owner ---------- */

function checkWords(texts: string[], field = 'name') {
  const word = medicalWord(...texts)
  if (word) throw ApiError.validation({ [field]: `"${word}" is a medical word. A salon must not promise to treat or heal.` })
}
const found = <T>(row: T | null, name: string) => {
  if (!row) throw ApiError.notFound(name)
  return row
}

/** Plans that were already sold keep their visits, price and days. */
export async function savePlan(salonId: string, input: PlanInput, id?: string) {
  checkWords([input.name, input.description])
  const services = await db.beautyService.findMany({ where: { salonId, isActive: true } })
  const sessions = pricedSessions(input.sessions, services)
  if (sessions.some(({ pricePaise }) => pricePaise === undefined)) throw ApiError.validation({ sessions: 'Choose services that you offer.' })
  const worth = sessions.reduce((sum, { count, pricePaise }) => sum + count * pricePaise!, 0)
  if (!worth) throw ApiError.validation({ sessions: 'These services are free, so they need no package.' })
  if (input.kind === 'package' && input.pricePaise > worth) {
    throw ApiError.validation({ pricePaise: 'A package cannot cost more than its visits one by one.' })
  }
  if (!id) return toPlan(await db.beautyPlan.create({ data: { salonId, ...input } }), services)
  await db.beautyPlan.updateMany({ where: { id, salonId }, data: input })
  return toPlan(found(await db.beautyPlan.findFirst({ where: { id, salonId } }), 'Package'), services)
}

export async function saveProduct(salonId: string, input: ProductInput, id?: string) {
  checkWords([input.name, input.description])
  if (!id) return toProduct(await db.beautyProduct.create({ data: { salonId, ...input } }))
  await db.beautyProduct.updateMany({ where: { id, salonId }, data: input })
  return toProduct(found(await db.beautyProduct.findFirst({ where: { id, salonId } }), 'Product'))
}

export async function saveCourse(salonId: string, { startDate, endDate, ...input }: CourseInput, id?: string) {
  const data = { ...input, startDate: new Date(startDate), endDate: new Date(endDate) }
  if (!id) {
    if (startDate <= dateOf(new Date())) throw ApiError.validation({ startDate: 'Choose a day after today.' })
    return toCourse(await db.beautyCourse.create({ data: { salonId, ...data } }), 0)
  }
  return db.$transaction(async (tx) => {
    await lockCourse(tx, id)
    const before = found(await tx.beautyCourse.findFirst({ where: { id, salonId } }), 'Course')
    const taken = await seatsTaken(id, tx)
    if (input.seats < taken) throw ApiError.validation({ seats: `${taken} seats are already taken.` })
    if (taken && (day(before.startDate) !== startDate || day(before.endDate) !== endDate)) {
      throw ApiError.validation({ startDate: 'Somebody has booked these dates. Add a new course for other dates.' })
    }
    return toCourse(await tx.beautyCourse.update({ where: { id }, data }), taken)
  })
}
/** Two people who want the last seat wait for each other here. */
export const lockCourse = (tx: Tx, id: string) => tx.$queryRaw`SELECT id FROM beauty_courses WHERE id = ${id}::uuid FOR UPDATE`

/* ---------- Admin ---------- */

const itemFields = {
  id: true, salonId: true, name: true, description: true, image: true, isActive: true, pricePaise: true, salon: { select: { name: true } },
} as const
const readers = {
  product: (where: object) => db.beautyProduct.findMany({ where, select: itemFields, orderBy: { name: 'asc' } }),
  course: (where: object) => db.beautyCourse.findMany({ where, select: itemFields, orderBy: { name: 'asc' } }),
  plan: (where: object) => db.beautyPlan.findMany({ where, select: itemFields, orderBy: { name: 'asc' } }),
}
const readItems = async (kind: SaleKind, where: object): Promise<ShopItemDto[]> =>
  (await readers[kind](where)).map(({ salon, ...row }) => ({ ...row, kind, salonName: salon.name }))

/** What all salons sell, also what is switched off. */
export const listItems = async () => (await Promise.all((['product', 'course', 'plan'] as const).map((kind) => readItems(kind, {})))).flat()

export async function describeItem(staffId: string, kind: SaleKind, id: string, description: string) {
  checkWords([description], 'description')
  const change = { where: { id }, data: { description } }
  const { count } = await (kind === 'product'
    ? db.beautyProduct.updateMany(change)
    : kind === 'course' ? db.beautyCourse.updateMany(change) : db.beautyPlan.updateMany(change))
  if (!count) throw ApiError.notFound('Item')
  await recordAudit(staffId, 'beauty.item.describe', `beauty_${kind}`, id, { description })
  return (await readItems(kind, { id }))[0]!
}

import { hsZoneInputSchema, type HsPlace, type HsService, type HsSettings, type HsZone, type HsZoneInput } from '@contracts/home-services'
import { recordAudit } from '@/core/audit/audit'
import { db } from '@/config/database'
import type { Prisma } from '@/generated/prisma/client'
import { ApiError } from '@/utils/ApiError'
import { getSettings, unique } from './catalog.service'
import { isInside, isServed, type Point } from './home-services.rules'

const toZone = (row: Prisma.HomeServiceZoneModel): HsZone => ({ ...hsZoneInputSchema.parse(row), id: row.id })

export async function zones(onlyActive = false) {
  const rows = await db.homeServiceZone.findMany({ where: onlyActive ? { isActive: true } : {}, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] })
  return rows.map(toZone)
}

export async function saveZone(staffId: string, input: HsZoneInput, id?: string) {
  const row = await unique('name', 'There is already a zone with this name.', () =>
    id ? db.homeServiceZone.update({ where: { id }, data: input }) : db.homeServiceZone.create({ data: input })
  )
  await recordAudit(staffId, 'home-services.zone.save', 'home_service_zones', row.id)
  return { id: row.id }
}

export async function zoneOf(id: string | null) {
  const row = id ? await db.homeServiceZone.findFirst({ where: { id, isActive: true } }) : null
  return row ? toZone(row) : null
}

/** Whether we come to this place. Without any zone, the list of cities in the settings decides. */
export async function placeOf(at: Point | null, city: string, settings?: HsSettings): Promise<HsPlace & { full: HsZone | null }> {
  const all = await zones(true)
  if (!all.length) {
    const { serviceCities } = settings ?? (await getSettings())
    // Without a city there is nothing to refuse yet.
    const served = !city || isServed(serviceCities, city)
    return { full: null, isComingSoon: false, isPaused: false, isServed: served, message: served ? '' : `We do not serve ${city} yet.`, zone: null }
  }
  const zone = at && all.find((z) => isInside(at, z.polygon))
  if (!zone) return { full: null, isComingSoon: false, isPaused: false, isServed: false, message: 'We do not come to this place yet.', zone: null }
  const { id, name, cashEnabled, onlineEnabled, isComingSoon, isPaused, pausedMessage } = zone
  return {
    full: zone,
    isComingSoon,
    isPaused,
    isServed: !isComingSoon,
    message: isComingSoon ? `We start in ${name} soon.` : isPaused ? pausedMessage || 'Bookings are paused here for a while.' : '',
    zone: { cashEnabled, id, name, onlineEnabled },
  }
}

/** Refuses a visit to a place we do not come to. Gives its zone, for the prices. */
export async function mustServe(at: Point, city: string, settings: HsSettings, paymentMethod: string) {
  const place = await placeOf(at, city, settings)
  if (!place.isServed || place.isPaused) throw ApiError.conflict(place.message, 'NOT_SERVED')
  if (place.zone && !(paymentMethod === 'cash' ? place.zone.cashEnabled : place.zone.onlineEnabled)) {
    throw ApiError.conflict('This way to pay is not available here. Choose the other one.', 'PAYMENT_METHOD_OFF')
  }
  return place.full
}

/** The service with the prices of a zone. */
export function pricedFor(service: HsService, zone: HsZone | null): HsService {
  if (!zone) return service
  const own = zone.prices[service.id]
  return {
    ...service,
    pricePaise: own ?? service.pricePaise,
    // The crossed-out price only makes sense above the price.
    originalPricePaise: own !== undefined && own >= service.originalPricePaise ? 0 : service.originalPricePaise,
    details: { ...service.details, options: service.details.options.map((o) => ({ ...o, pricePaise: zone.prices[`${service.id}:${o.id}`] ?? o.pricePaise })) },
  }
}

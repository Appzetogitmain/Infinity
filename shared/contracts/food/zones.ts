import { z } from 'zod'
import { locationSchema } from '../accounts'
import { foodStates } from './index'

/** Contracts for the areas Food serves and for the live view of delivery partners. */
const text = (max: number) => z.string().trim().max(max)

export type ZonePoint = z.infer<typeof locationSchema>

export const ZONE_MIN_POINTS = 3
export const ZONE_MAX_POINTS = 200

/* ---------- Geometry ---------- */

const KM_PER_DEGREE = 111.32
/** Smaller than a house: the points are on one line or one spot. */
const MIN_AREA_KM2 = 0.0001

type Flat = { x: number; y: number }

/**
 * How much shorter a degree of longitude is than a degree of latitude, at the middle latitude of
 * the points. The middle, so the answer does not depend on which corner comes first.
 */
const narrowing = (points: ZonePoint[]) =>
  Math.cos(((points.reduce((sum, point) => sum + point.latitude, 0) / (points.length || 1)) * Math.PI) / 180)

/**
 * The points on a flat sheet, in kilometres from the first point. Right to a few metres for a
 * city; not meant for shapes that cross the date line or reach a pole.
 */
function flatten(points: ZonePoint[]): Flat[] {
  const origin = points[0]
  if (!origin) return []
  const narrow = narrowing(points)
  return points.map((point) => ({
    x: (point.longitude - origin.longitude) * KM_PER_DEGREE * narrow,
    y: (point.latitude - origin.latitude) * KM_PER_DEGREE,
  }))
}

/** Twice the area, below zero when the corners run clockwise. */
function twiceSignedArea(flat: Flat[]) {
  let sum = 0
  for (let i = 0; i < flat.length; i++) {
    const a = flat[i]!
    const b = flat[(i + 1) % flat.length]!
    sum += a.x * b.y - b.x * a.y
  }
  return sum
}

/** The area inside the corners in square kilometres. The last corner joins the first. */
export const polygonAreaKm2 = (points: ZonePoint[]) => Math.abs(twiceSignedArea(flatten(points))) / 2

/** The middle of the shape, for its label. Corners that enclose nothing give their average. */
export function polygonCentre(points: ZonePoint[]): ZonePoint | null {
  const origin = points[0]
  if (!origin) return null
  const flat = flatten(points)
  const twice = twiceSignedArea(flat)
  if (Math.abs(twice) / 2 < MIN_AREA_KM2) {
    return {
      latitude: points.reduce((sum, point) => sum + point.latitude, 0) / points.length,
      longitude: points.reduce((sum, point) => sum + point.longitude, 0) / points.length,
    }
  }
  let x = 0
  let y = 0
  for (let i = 0; i < flat.length; i++) {
    const a = flat[i]!
    const b = flat[(i + 1) % flat.length]!
    const cross = a.x * b.y - b.x * a.y
    x += (a.x + b.x) * cross
    y += (a.y + b.y) * cross
  }
  return {
    latitude: origin.latitude + y / (3 * twice) / KM_PER_DEGREE,
    longitude: origin.longitude + x / (3 * twice) / (KM_PER_DEGREE * narrowing(points)),
  }
}

/** A circle as corners, because a zone is stored as corners only. The corners stand on the circle. */
export function circlePolygon(centre: ZonePoint, radiusKm: number, corners = 48): ZonePoint[] {
  const narrow = narrowing([centre])
  return Array.from({ length: corners }, (_, index) => {
    const angle = (index / corners) * 2 * Math.PI
    return {
      latitude: Number((centre.latitude + (radiusKm * Math.cos(angle)) / KM_PER_DEGREE).toFixed(6)),
      longitude: Number((centre.longitude + (radiusKm * Math.sin(angle)) / (KM_PER_DEGREE * narrow)).toFixed(6)),
    }
  })
}

/**
 * Whether the place is inside the corners. Counts how often a line going east from the place
 * crosses an edge: an odd number is inside. A place exactly on an edge can fall on either side.
 */
export function isInsidePolygon(place: ZonePoint, polygon: ZonePoint[]) {
  let isInside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!
    const b = polygon[j]!
    const isBetween = a.latitude > place.latitude !== b.latitude > place.latitude
    if (!isBetween) continue
    const crossingAt =
      a.longitude + ((place.latitude - a.latitude) * (b.longitude - a.longitude)) / (b.latitude - a.latitude)
    if (place.longitude < crossingAt) isInside = !isInside
  }
  return isInside
}

const isOnEarth = ({ latitude, longitude }: ZonePoint) =>
  Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180

/** Why these corners cannot be a zone, in words for the admin. Empty when they can. */
export function polygonProblem(points: ZonePoint[]) {
  if (points.length < ZONE_MIN_POINTS) return `Mark at least ${ZONE_MIN_POINTS} points.`
  if (points.length > ZONE_MAX_POINTS) return `A zone can have at most ${ZONE_MAX_POINTS} points.`
  const wrong = points.findIndex((point) => !isOnEarth(point))
  if (wrong >= 0) {
    return `Point ${wrong + 1} is not a place: latitude is between -90 and 90, longitude between -180 and 180.`
  }
  const different = new Set(points.map((point) => `${point.latitude},${point.longitude}`))
  if (different.size < ZONE_MIN_POINTS) return `At least ${ZONE_MIN_POINTS} points must be different places.`
  if (polygonAreaKm2(points) < MIN_AREA_KM2) return 'These points lie on one line. They must enclose an area.'
  return ''
}

type NamedZone = { id: string; name: string; polygon: ZonePoint[] }

/** The first zone the place is in, or null. */
export const zoneAt = <T extends NamedZone>(zones: T[], place: ZonePoint): T | null =>
  zones.find((zone) => isInsidePolygon(place, zone.polygon)) ?? null

/**
 * Whether Food delivers to the place. Until an admin has drawn an active zone, everywhere is
 * served, so the app works as it did before zones existed.
 */
export function checkServed(activeZones: NamedZone[], place: ZonePoint): ZoneCheck {
  const zone = zoneAt(activeZones, place)
  return { isServed: !activeZones.length || !!zone, zone: zone && { id: zone.id, name: zone.name } }
}

/* ---------- Zones (admin) ---------- */

export const zonePolygonSchema = z.array(locationSchema).superRefine((points, context) => {
  const problem = polygonProblem(points)
  if (problem) context.addIssue({ code: 'custom', message: problem })
})

export const zoneInputSchema = z.object({
  name: text(80).min(1, 'Enter a name.'),
  city: text(80).min(1, 'Enter the city.'),
  /** The corners in order. The last one joins the first. */
  polygon: zonePolygonSchema,
  isActive: z.boolean().default(true),
  notes: text(500).default(''),
})
export type ZoneInput = z.infer<typeof zoneInputSchema>

export const zoneSchema = z.object({
  ...zoneInputSchema.shape,
  // What is stored is sent as it is, so one odd row cannot hide the whole list.
  polygon: z.array(locationSchema),
  id: z.uuid(),
  /** Approved restaurants that stand inside it. */
  restaurantCount: z.number().int(),
  /** Delivery partners who are online inside it now. */
  driverCount: z.number().int(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
})
export type ZoneDto = z.infer<typeof zoneSchema>

/* ---------- "Do you deliver here?" (customer) ---------- */

/** A number from the address bar. An empty value is missing, not 0. */
const degrees = (limit: number) => z.string().trim().min(1).pipe(z.coerce.number<string>().min(-limit).max(limit))

export const zoneCheckQuerySchema = z.object({ latitude: degrees(90), longitude: degrees(180) })

const zoneRefSchema = z.object({ id: z.uuid(), name: z.string() })
export const zoneCheckSchema = z.object({ isServed: z.boolean(), zone: zoneRefSchema.nullable() })
export type ZoneCheck = z.infer<typeof zoneCheckSchema>

/* ---------- Live map (admin) ---------- */

export const liveDriverSchema = z.object({
  accountId: z.uuid(),
  name: z.string(),
  /** For admins only. */
  phone: z.string(),
  vehicleType: z.string(),
  vehicleNumber: z.string(),
  location: locationSchema,
  /** When the driver's phone reported this position. */
  locatedAt: z.iso.datetime(),
  /** The active zone the driver is in now. */
  zone: zoneRefSchema.nullable(),
  /** The order they are delivering. With several, the one placed first. */
  order: z
    .object({ id: z.uuid(), number: z.string(), restaurantName: z.string(), status: z.enum(foodStates) })
    .nullable(),
})
export type LiveDriverDto = z.infer<typeof liveDriverSchema>

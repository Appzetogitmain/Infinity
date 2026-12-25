import { Router } from 'express'
import { z } from 'zod'
import { placeAtSchema, searchPlacesSchema, type FoundPlace } from '@contracts/places'
import { env } from '../../config/env'
import { logger } from '../../config/logger'
import { redis } from '../../config/redis'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { requireAccount } from '../auth/accounts'
import { getAppSettings } from '../settings/app-settings'
import type { Point } from './geo'

/* Google is asked from here, so its key never leaves the server and answers can be shared. */
const SEARCH_URL = 'https://places.googleapis.com/v1/places:searchText'
const GEOCODE_URL = 'https://maps.googleapis.com/maps/api/geocode/json'
const CACHE_SECONDS = 24 * 60 * 60
const NEAR_METERS = 50_000

const searchAnswer = z.object({
  places: z
    .array(
      z.object({
        displayName: z.object({ text: z.string() }),
        formattedAddress: z.string(),
        location: z.object({ latitude: z.number(), longitude: z.number() }),
      })
    )
    .default([]),
})
const geocodeAnswer = z.object({
  status: z.enum(['OK', 'ZERO_RESULTS']),
  results: z.array(z.object({ formatted_address: z.string() })),
})

async function mapsKey() {
  const key = (await getAppSettings()).keys.GOOGLE_MAPS_SERVER_API_KEY?.value ?? env.GOOGLE_MAPS_SERVER_API_KEY
  if (!key) throw new ApiError(503, 'Place search is not set up. Choose the place on the map.', 'PLACES_UNAVAILABLE')
  return key
}

/** Answers from Redis when someone asked the same before. */
async function cached<T>(key: string, ask: () => Promise<T>): Promise<T> {
  const saved = await redis.get(key).catch(() => null)
  if (saved) return JSON.parse(saved) as T
  try {
    const answer = await ask()
    await redis.set(key, JSON.stringify(answer), 'EX', CACHE_SECONDS).catch(() => undefined)
    return answer
  } catch (error) {
    if (error instanceof ApiError) throw error
    logger.warn({ error: (error as Error).message }, 'The place service gave no answer')
    throw new ApiError(503, 'Place search does not answer. Choose the place on the map.', 'PLACES_UNAVAILABLE')
  }
}

/** Reads an answer without ever putting the address, which can hold the key, into an error. */
async function read<T extends z.ZodType>(response: Response, schema: T): Promise<z.infer<T>> {
  if (!response.ok) throw new Error(`Google answered ${response.status}`)
  return schema.parse(await response.json())
}

export const searchPlaces = (q: string, near: Point) =>
  // One decimal is about 11 km: close enough to prefer places of the same city.
  cached<FoundPlace[]>(`places:${q.toLowerCase()}:${near.latitude.toFixed(1)},${near.longitude.toFixed(1)}`, async () => {
    const response = await fetch(SEARCH_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': await mapsKey(),
        'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location',
      },
      body: JSON.stringify({
        textQuery: q, regionCode: 'IN', pageSize: 8, locationBias: { circle: { center: near, radius: NEAR_METERS } },
      }),
      signal: AbortSignal.timeout(5_000),
    })
    const { places } = await read(response, searchAnswer)
    return places.map((place) => ({ name: place.displayName.text, address: place.formattedAddress, ...place.location }))
  })

/** The address of a point. Empty when Google knows none. */
export const placeAt = (point: Point) =>
  cached<FoundPlace>(`place:${point.latitude.toFixed(4)},${point.longitude.toFixed(4)}`, async () => {
    const query = new URLSearchParams({ latlng: `${point.latitude},${point.longitude}`, region: 'in', key: await mapsKey() })
    const response = await fetch(`${GEOCODE_URL}?${query}`, { signal: AbortSignal.timeout(5_000) })
    const address = (await read(response, geocodeAnswer)).results[0]?.formatted_address ?? ''
    return { ...point, name: address.split(',')[0]!, address }
  })

export const placeRoutes = Router()
  .use(requireAccount('customer', 'driver', 'partner'))
  // Only the key made for apps and browsers. The server key is never sent out.
  .get('/map-key', async (_req, res) => {
    const key = (await getAppSettings()).keys.GOOGLE_MAPS_API_KEY?.value.trim()
    res.set('Cache-Control', 'private, max-age=300')
    res.json({ success: true, data: { key: key || null } })
  })
  .get('/', async (req, res) => {
    const { q, ...near } = parse(searchPlacesSchema, req.query)
    res.json({ success: true, data: await searchPlaces(q, near) })
  })
  .get('/at', async (req, res) => {
    const point = parse(placeAtSchema, req.query)
    // The point that was asked for, not that of an earlier answer nearby.
    res.json({ success: true, data: { ...(await placeAt(point)), ...point } })
  })

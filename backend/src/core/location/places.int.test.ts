import { randomInt, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { hashToken, newToken } from '../auth/tokens'

const KEY = 'test-maps-key'
const settings = vi.hoisted(() => ({ keys: {} as Record<string, { value: string }> }))
vi.mock('@/core/settings/app-settings', () => ({ getAppSettings: async () => settings }))
/** Google itself is never called. */
const google = vi.fn<typeof fetch>()
vi.stubGlobal('fetch', google)

const token = newToken()
let accountId: string
/** A new text each time, so an answer saved by an earlier run is never used. */
const newSearch = () => ({ q: `Rajwada ${randomUUID()}`, latitude: 22.72, longitude: 75.86 })
const get = (path: string, query: object) =>
  request(app).get(`/api/v1/places${path}`).query(query).set('Authorization', `Bearer ${token}`)

beforeAll(async () => {
  const account = await db.account.create({
    data: {
      phone: `7${String(randomInt(1e9)).padStart(9, '0')}`, role: 'customer',
      sessions: { create: { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3_600_000) } },
    },
  })
  accountId = account.id
})
beforeEach(() => {
  google.mockReset()
  settings.keys = { GOOGLE_MAPS_SERVER_API_KEY: { value: KEY } }
})
afterAll(async () => {
  await db.account.delete({ where: { id: accountId } })
  await db.$disconnect()
  redis.disconnect()
})

describe('places', () => {
  it('finds places and asks Google once for the same search', async () => {
    const place = { displayName: { text: 'Rajwada Palace' }, formattedAddress: 'Rajwada, Indore', location: { latitude: 22.7185, longitude: 75.8553 } }
    google.mockImplementation(async () => Response.json({ places: [place] }))
    const search = newSearch()
    const found = [{ name: 'Rajwada Palace', address: 'Rajwada, Indore', latitude: 22.7185, longitude: 75.8553 }]
    expect((await get('/', search).expect(200)).body.data).toEqual(found)
    expect((await get('/', { ...search, q: search.q.toUpperCase() }).expect(200)).body.data).toEqual(found)
    expect(google).toHaveBeenCalledTimes(1)
  })

  it('names a point on the map, and keeps the point that was asked for', async () => {
    google.mockImplementation(async () => Response.json({ status: 'OK', results: [{ formatted_address: 'MG Road, Indore' }] }))
    const point = { latitude: randomInt(-80e4, 80e4) / 1e4, longitude: randomInt(-170e4, 170e4) / 1e4 }
    expect((await get('/at', point).expect(200)).body.data).toEqual({ ...point, name: 'MG Road', address: 'MG Road, Indore' })
    const near = { ...point, latitude: Number((point.latitude + 0.00001).toFixed(5)) }
    expect((await get('/at', near).expect(200)).body.data).toMatchObject(near)
    expect(google).toHaveBeenCalledTimes(1)
  })

  it('says so when there is no key or no answer, and does not remember it', async () => {
    const search = newSearch()
    settings.keys = {}
    expect((await get('/', search).expect(503)).body.code).toBe('PLACES_UNAVAILABLE')
    expect(google).not.toHaveBeenCalled()

    settings.keys = { GOOGLE_MAPS_SERVER_API_KEY: { value: KEY } }
    google.mockImplementation(async () => new Response('', { status: 403 }))
    const failed = await get('/', search).expect(503)
    expect(failed.body.code).toBe('PLACES_UNAVAILABLE')
    expect(failed.text).not.toContain(KEY)

    google.mockImplementation(async () => Response.json({}))
    expect((await get('/', search).expect(200)).body.data).toEqual([])
  })

  it('refuses a signed-out request and a text that is too short', async () => {
    await request(app).get('/api/v1/places').query(newSearch()).expect(401)
    await get('/', { ...newSearch(), q: 'ab' }).expect(422)
    expect(google).not.toHaveBeenCalled()
  })
})

import { generateKeyPairSync, createVerify } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../../config/database'
import { getAppSettings } from '../settings/app-settings'
import { pushClosed, pushNotice, pushRequest, type PushRequest } from './push'

vi.mock('../settings/app-settings', () => ({ getAppSettings: vi.fn() }))
vi.mock('../../config/database', () => ({ db: { pushDevice: { findMany: vi.fn(), deleteMany: vi.fn() } } }))

// A key made for this test only, in place of the real Firebase service account.
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const account = { project_id: 'demo', client_email: 'push@demo.test', private_key: privateKey }
const saved = (value?: string) => vi.mocked(getAppSettings).mockResolvedValue({ canSave: true, keys: value ? { FIREBASE_SERVICE_ACCOUNT: { value } } : {} })
const devices = (...tokens: string[]) => vi.mocked(db.pushDevice.findMany).mockResolvedValue(tokens.map((token) => ({ token })) as never)

const request: PushRequest = {
  key: 'order-1',
  title: 'New food order',
  amountPaise: 47050,
  line1: '#F-1 · 2 items',
  line2: '2× Paneer Tikka',
  accept: { path: '/food/partner/restaurants/r/orders/order-1/status', body: { to: 'confirmed' } },
}
const build = () => vi.fn(async () => ({ to: ['partner-1'], request }))

/** Stands in for Google: gives a token, then answers each message with `status`. */
function google(status: (token: string) => number = () => 200) {
  const calls: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    if (url.includes('oauth2')) return Response.json({ access_token: 'access', expires_in: 3600 })
    return new Response('{}', { status: status(JSON.parse(init.body as string).message.token) })
  })
  return calls
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
})

describe('push', () => {
  it('does nothing until the service account is saved', async () => {
    saved()
    const calls = google()
    const built = build()
    await pushRequest(built)
    expect(built).not.toHaveBeenCalled()
    expect(calls).toHaveLength(0)
  })

  it('signs in to Google and sends the request to every phone as data', async () => {
    saved(JSON.stringify(account))
    devices('phone-a', 'phone-b')
    const calls = google()
    await pushRequest(build())

    const signIn = new URLSearchParams(calls[0]!.init.body as URLSearchParams).get('assertion')!
    const [header, claims, signature] = signIn.split('.')
    expect(createVerify('RSA-SHA256').update(`${header}.${claims}`).verify(publicKey, signature!, 'base64url')).toBe(true)
    expect(JSON.parse(Buffer.from(claims!, 'base64url').toString())).toMatchObject({ iss: account.client_email })

    const sent = calls.slice(1)
    expect(sent).toHaveLength(2)
    expect(sent[0]!.url).toBe('https://fcm.googleapis.com/v1/projects/demo/messages:send')
    expect(JSON.parse(sent[0]!.init.body as string).message).toEqual({
      token: 'phone-a',
      android: { priority: 'HIGH', ttl: '60s' },
      data: {
        type: 'request',
        key: 'order-1',
        title: 'New food order',
        amount: '₹470.50',
        line1: '#F-1 · 2 items',
        line2: '2× Paneer Tikka',
        acceptPath: '/food/partner/restaurants/r/orders/order-1/status',
        acceptBody: '{"to":"confirmed"}',
        seconds: '60',
      },
    })
  })

  it('sends a notice that Android can draw by itself', async () => {
    saved(JSON.stringify(account))
    devices('phone-a')
    const calls = google()
    await pushNotice(['customer-1'], { key: 'fitness:1', title: 'A place opened', body: 'Take it.' })
    expect(JSON.parse(calls.at(-1)!.init.body as string).message).toEqual({
      token: 'phone-a',
      android: { priority: 'HIGH', ttl: '3600s' },
      data: { type: 'notice', key: 'fitness:1' },
      notification: { title: 'A place opened', body: 'Take it.' },
    })
  })

  it('forgets a phone the app was removed from', async () => {
    saved(JSON.stringify(account))
    devices('gone', 'here')
    google((token) => (token === 'gone' ? 404 : 200))
    await pushClosed('order-1', async () => ['partner-1'])
    expect(db.pushDevice.deleteMany).toHaveBeenCalledExactlyOnceWith({ where: { token: 'gone' } })
  })

  it('never fails the order that caused it', async () => {
    saved('not json')
    await expect(pushRequest(build())).resolves.toBeUndefined()
    saved(JSON.stringify(account))
    vi.mocked(db.pushDevice.findMany).mockRejectedValue(new Error('no such table'))
    await expect(pushRequest(build())).resolves.toBeUndefined()
  })
})

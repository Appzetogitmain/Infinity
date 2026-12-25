import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAppSettings } from '../settings/app-settings'
import { checkOtp, requestOtp } from './otp'

// As on the live server, where the fixed code is refused unless Default OTP is on.
vi.mock('../../config/env', () => ({
  env: { NODE_ENV: 'test', ENCRYPTION_KEY: '0'.repeat(64) },
  isProduction: true,
}))
vi.mock('../settings/app-settings', () => ({ getAppSettings: vi.fn() }))

const { stored, table } = vi.hoisted(() => {
  const stored: { codeHash: string; id: string }[] = []
  const table = {
    findMany: async () => [],
    updateMany: async () => ({ count: 1 }),
    deleteMany: async () => ({ count: 0 }),
    create: async ({ data }: { data: { codeHash: string } }) => {
      stored.push({ ...data, id: String(stored.length) })
      return stored.at(-1)
    },
    findFirst: async () => stored.at(-1),
  }
  return { stored, table }
})
vi.mock('../../config/database', () => ({
  db: {
    otpChallenge: table,
    $transaction: (run: (tx: unknown) => unknown) =>
      run({ otpChallenge: table, $executeRaw: async () => 0 }),
  },
}))

const save = (settings: Record<string, string>) =>
  vi.mocked(getAppSettings).mockResolvedValue({
    canSave: true,
    keys: Object.fromEntries(Object.entries(settings).map(([name, value]) => [name, { value }])),
  })

const GATEWAY = {
  SMS_INDIA_HUB_API_KEY: 'key',
  SMS_INDIA_HUB_SENDER_ID: 'sender',
  SMS_INDIA_HUB_DLT_TEMPLATE_ID: 'template',
  SMS_INDIA_HUB_OTP_TEMPLATE: 'Your code is ##var##',
}

describe('Default OTP', () => {
  const send = vi.fn(async () => new Response('{"ErrorCode":"000"}'))
  beforeEach(() => {
    stored.length = 0
    send.mockClear()
    vi.stubGlobal('fetch', send)
  })
  afterEach(() => void vi.unstubAllGlobals())

  it('logs in with the fixed code and sends no SMS, even with a gateway saved', async () => {
    save({ ...GATEWAY, USE_DEFAULT_OTP: 'true' })
    await requestOtp('login:partner', '9000000001')
    expect(send).not.toHaveBeenCalled()
    await expect(checkOtp('login:partner', '9000000001', '111111')).rejects.toThrow('wrong')
    await expect(checkOtp('login:partner', '9000000001', '123456')).resolves.toBeUndefined()
  })

  it('needs no gateway at all', async () => {
    save({ USE_DEFAULT_OTP: 'true' })
    await expect(requestOtp('login:customer', '9000000001')).resolves.toMatchObject({
      resendAfterSeconds: 30,
    })
  })

  it('changes nothing while off: no gateway means no code', async () => {
    save({ USE_DEFAULT_OTP: 'false' })
    await expect(requestOtp('login:partner', '9000000001')).rejects.toMatchObject({
      code: 'SMS_UNAVAILABLE',
    })
    expect(stored).toHaveLength(0)
  })

  it('changes nothing while off: a gateway sends the SMS', async () => {
    save(GATEWAY)
    await requestOtp('login:partner', '9000000001')
    expect(send).toHaveBeenCalledTimes(1)
  })
})

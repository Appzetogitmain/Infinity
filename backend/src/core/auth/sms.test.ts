import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getAppSettings } from '../settings/app-settings'
import { checkOtp, requestOtp } from './otp'
import { isTestPhone } from './sms'

vi.mock('../settings/app-settings', () => ({ getAppSettings: vi.fn() }))

const save = (settings: Record<string, string>) =>
  vi.mocked(getAppSettings).mockResolvedValue({
    canSave: true,
    keys: Object.fromEntries(Object.entries(settings).map(([name, value]) => [name, { value }])),
  })

describe('test phones', () => {
  beforeEach(() => save({}))

  it('are the listed phones, however they are typed', async () => {
    save({
      USE_DEFAULT_TEST_PHONE: 'true',
      DEFAULT_TEST_PHONE: '+91 90000 00001',
      DEFAULT_TEST_PHONES: '9000000002, 09000000003,',
    })
    for (const phone of ['9000000001', '9000000002', '9000000003']) expect(await isTestPhone(phone)).toBe(true)
    expect(await isTestPhone('9000000004')).toBe(false)
    expect(await isTestPhone('')).toBe(false)
  })

  it('of the team log in with the fixed code only, as often as needed', async () => {
    for (const phone of ['9999900001', '9999900002', '9999900003']) {
      for (let i = 0; i < 7; i++) await requestOtp('login:driver', phone)
      await expect(checkOtp('login:driver', phone, '123456')).resolves.toBeUndefined()
      await expect(checkOtp('login:driver', phone, '111111')).rejects.toThrow('wrong')
    }
  })

  it('are off unless they are switched on', async () => {
    expect(await isTestPhone('9000000001')).toBe(false)
    save({ DEFAULT_TEST_PHONE: '9000000001' })
    expect(await isTestPhone('9000000001')).toBe(false)
    save({ USE_DEFAULT_TEST_PHONE: 'false', DEFAULT_TEST_PHONE: '9000000001' })
    expect(await isTestPhone('9000000001')).toBe(false)
  })

  it('are nobody while the list is empty or has no valid phone', async () => {
    save({ USE_DEFAULT_TEST_PHONE: 'true', DEFAULT_TEST_PHONE: '', DEFAULT_TEST_PHONES: 'all,12345' })
    expect(await isTestPhone('9000000001')).toBe(false)
  })
})

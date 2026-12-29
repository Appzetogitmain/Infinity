import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/config/database'
import { getAppSetting } from '@/core/settings/app-settings'
import { getCaptainRules, overCashLimit, postDelivery } from './captain-wallet'
import { postEntry } from './wallet'

vi.mock('@/core/settings/app-settings', () => ({ getAppSetting: vi.fn(), saveAppSettings: vi.fn() }))
vi.mock('@/core/auth/auth.routes', () => ({ staffOf: vi.fn() }))
vi.mock('./wallet', () => ({ postEntry: vi.fn(), balanceOf: vi.fn(), lockWallet: vi.fn() }))
vi.mock('@/config/database', () => ({ db: { taxiSetting: { findUnique: vi.fn() }, walletEntry: { groupBy: vi.fn() } } }))

const tx = {} as never
const delivery = { driverId: 'captain', orderId: 'order', payPaise: 5_000 }
const saved = (rules: object) => vi.mocked(getAppSetting).mockResolvedValue(JSON.stringify(rules))

beforeEach(() => vi.resetAllMocks())

describe('a delivery in the captain wallet', () => {
  it('takes the cash they hold, less their pay', async () => {
    await postDelivery(tx, { ...delivery, cashPaise: 50_000 })
    expect(postEntry).toHaveBeenCalledWith(tx, { accountId: 'captain', amountPaise: -45_000, kind: 'delivery.cash', reference: 'delivery:order' })
  })

  it('adds their pay when the customer paid online', async () => {
    await postDelivery(tx, { ...delivery, cashPaise: 0 })
    expect(postEntry).toHaveBeenCalledWith(tx, { accountId: 'captain', amountPaise: 5_000, kind: 'delivery.pay', reference: 'delivery:order' })
  })
})

describe('the cash limit', () => {
  it('is the old limit of rides until the rules are saved', async () => {
    vi.mocked(db.taxiSetting.findUnique).mockResolvedValue({ value: { maxDriverDebtPaise: 30_000 } } as never)
    expect(await getCaptainRules()).toEqual({ cashLimitPaise: 30_000, minWithdrawalPaise: 10_000 })
    saved({ cashLimitPaise: 200_000, minWithdrawalPaise: 50_000 })
    expect(await getCaptainRules()).toEqual({ cashLimitPaise: 200_000, minWithdrawalPaise: 50_000 })
  })

  it('blocks nobody when there is none', async () => {
    saved({ cashLimitPaise: 0 })
    expect(await overCashLimit(['captain'])).toEqual([])
    expect(db.walletEntry.groupBy).not.toHaveBeenCalled()
  })

  it('names the captains who hold more than it', async () => {
    saved({ cashLimitPaise: 200_000 })
    vi.mocked(db.walletEntry.groupBy).mockResolvedValue([{ accountId: 'captain' }] as never)
    expect(await overCashLimit(['captain', 'other'])).toEqual(['captain'])
    expect(db.walletEntry.groupBy).toHaveBeenCalledWith(expect.objectContaining({ having: { amountPaise: { _sum: { lt: -200_000 } } } }))
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/config/database'
import { recordAudit } from '@/core/audit/audit'
import { recordPayment, reversePayment } from '../withdrawals.service'

vi.mock('@/core/audit/audit', () => ({ recordAudit: vi.fn() }))
vi.mock('@/config/database', () => ({ db: { $transaction: vi.fn(), groceryWithdrawal: { findUnique: vi.fn() } } }))

const tx = {
  $executeRaw: vi.fn(),
  $queryRaw: vi.fn(),
  groceryStore: { count: vi.fn() },
  groceryWithdrawal: { findUnique: vi.fn(), count: vi.fn(), create: vi.fn(), updateMany: vi.fn(), groupBy: vi.fn() },
}
const payment = { id: 'payment', amountPaise: 6_000, method: 'upi', reference: 'UTR1', note: '' } as const

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.$transaction).mockImplementation(((run: (client: typeof tx) => unknown) => run(tx)) as never)
  tx.groceryStore.count.mockResolvedValue(1)
  tx.groceryWithdrawal.count.mockResolvedValue(0)
  // Earned Rs 100 and paid Rs 40 before, so Rs 60 is due.
  tx.$queryRaw.mockResolvedValue([{ id: 'store', earnedPaise: 10_000, cashPaise: 0 }])
  tx.groceryWithdrawal.groupBy.mockResolvedValue([{ storeId: 'store', _sum: { amountPaise: 4_000 } }])
})

describe('a payment an admin writes down', () => {
  it('is kept as a paid request the admin made', async () => {
    await recordPayment('store', 'admin', payment)
    expect(tx.groceryWithdrawal.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 'payment', storeId: 'store', amountPaise: 6_000, status: 'paid', requestedBy: 'admin', paidBy: 'admin',
        payTo: { method: 'UPI', details: [] },
      }),
    })
    expect(recordAudit).toHaveBeenCalledOnce()
  })

  it('cannot be more than what is due', async () => {
    await expect(recordPayment('store', 'admin', { ...payment, amountPaise: 6_001 })).rejects.toThrow()
    expect(tx.groceryWithdrawal.create).not.toHaveBeenCalled()
  })

  it('waits while the seller has a request open', async () => {
    tx.groceryWithdrawal.count.mockResolvedValue(1)
    await expect(recordPayment('store', 'admin', payment)).rejects.toMatchObject({ code: 'WITHDRAWAL_WAITING' })
    expect(tx.groceryWithdrawal.create).not.toHaveBeenCalled()
  })

  it('is written once when it is sent twice', async () => {
    tx.groceryWithdrawal.findUnique.mockResolvedValue({ storeId: 'store' })
    await recordPayment('store', 'admin', payment)
    expect(tx.groceryWithdrawal.create).not.toHaveBeenCalled()
    expect(recordAudit).not.toHaveBeenCalled()
  })
})

describe('taking a payment back', () => {
  const row = (requestedBy: string) => ({ storeId: 'store', requestedBy, paidBy: 'admin', amountPaise: 6_000 }) as never

  it('works for one an admin wrote down', async () => {
    vi.mocked(db.groceryWithdrawal.findUnique).mockResolvedValue(row('admin'))
    tx.groceryWithdrawal.updateMany.mockResolvedValue({ count: 1 })
    await reversePayment('payment', 'admin', 'Typed twice')
    expect(tx.groceryWithdrawal.updateMany).toHaveBeenCalledWith({
      where: { id: 'payment', status: 'paid' }, data: { status: 'rejected', rejectionReason: 'Typed twice' },
    })
  })

  it('is not possible for a request of a seller', async () => {
    vi.mocked(db.groceryWithdrawal.findUnique).mockResolvedValue(row('seller'))
    await expect(reversePayment('payment', 'admin', 'Typed twice')).rejects.toThrow()
    expect(tx.groceryWithdrawal.updateMany).not.toHaveBeenCalled()
  })
})

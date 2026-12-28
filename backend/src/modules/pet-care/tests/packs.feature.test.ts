import { expect, it, vi } from 'vitest'
import { goingSchema } from '@contracts/pet-care/features'
import { db } from '@/config/database'
import { dateOf } from '../days'
import { packs } from '../packs.feature'

vi.mock('@/config/database', async () => ({ db: (await import('./memory-db')).memoryDb() }))
vi.mock('@/core/notifications/push', () => ({ pushNotice: vi.fn(async () => undefined), pushRequest: async () => undefined, pushClosed: async () => undefined }))

it('shows packs to pay, active and ended ones on the first page of the customer', async () => {
  const customerId = crypto.randomUUID()
  const pet = await db.petProfile.create({ data: { ownerId: customerId, name: 'Bruno', species: 'dog', size: 'large', temperament: 'calm' } })
  const provider = await db.petProvider.create({
    data: { ownerId: crypto.randomUUID(), works: ['daycare'], name: 'Happy Days', ownerName: 'Meera', phone: '9000000001', addressLine: '12 MG Road', city: 'Indore', state: 'MP', pincode: '452001', latitude: 22.72, longitude: 75.86, species: ['dog'] },
  })
  const add = async (status: string, kind: string, units: number, more: object = {}) => {
    const order = await db.order.create({ data: { module: 'pet-care', customerId, status, totalPaise: 100_050, idempotencyKey: crypto.randomUUID() } as never })
    await db.petPack.create({
      data: { orderId: order.id, kind, petId: pet.id, providerId: provider.id, customerName: 'Asha', customerPhone: '9000000010', name: 'Pack', units, validDays: 30, pricePaise: 100_050, commissionBps: 0, payBy: new Date(), ...more },
    })
    return order.id
  }
  const active = await add('active', 'daycare', 12, { endsOn: dateOf('2027-01-24') })
  await db.petPackEntry.create({ data: { packId: active, kind: 'bought', units: 12, reference: 'a' } })
  await db.petPackEntry.create({ data: { packId: active, kind: 'used', units: -5, reference: 'b' } })
  await add('awaiting_payment', 'daycare', 6)
  await add('finished', 'training', 4, { endsOn: dateOf('2027-01-24') })

  expect(goingSchema.array().parse(await packs.going!(customerId))).toMatchObject([
    { title: 'Pack for Bruno', line: 'Happy Days · 4 lessons', isCurrent: false, tone: 'done', ask: '' },
    { line: 'Happy Days · 6 days', isCurrent: true, ask: '₹1,000.50 to pay' },
    { id: active, line: 'Happy Days · 7 of 12 days left, until 24 Jan 2027', isCurrent: true, ask: '' },
  ])
  expect(await packs.going!(crypto.randomUUID())).toEqual([])
})

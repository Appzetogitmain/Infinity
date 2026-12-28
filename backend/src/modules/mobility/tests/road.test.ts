import { expect, it, vi } from 'vitest'
import { measureRoute } from '@/core/location/route'
import { roadThrough } from '../road'

vi.mock('@/core/location/route', () => ({ measureRoute: vi.fn() }))

it('asks for the road with coordinates only, as Google refuses an address', async () => {
  const pickup = { latitude: 22.7185, longitude: 75.8553, address: 'Rajwada' }
  await roadThrough([pickup, { latitude: 22.7533, longitude: 75.8937 }])
  expect(measureRoute).toHaveBeenCalledWith([
    { latitude: 22.7185, longitude: 75.8553 },
    { latitude: 22.7533, longitude: 75.8937 },
  ])
})

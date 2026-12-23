import { z } from 'zod'

const serviceState = z.enum(['up', 'down'])

export const healthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  services: z.object({ database: serviceState, redis: serviceState }),
  time: z.iso.datetime(),
})
export type Health = z.infer<typeof healthSchema>

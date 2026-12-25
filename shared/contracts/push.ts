import { z } from 'zod'

/** The Firebase address of an app on a phone, so that requests reach it while it is closed. */
export const pushDeviceSchema = z.object({ token: z.string().min(20).max(4096) })

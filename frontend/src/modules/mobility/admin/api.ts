import type { z } from 'zod'
import { adminSession } from '../../../shell/session'

export const api = <T extends z.ZodType>(
  path: string,
  schema: T,
  options?: Parameters<typeof adminSession.moduleRequest>[3]
) => adminSession.moduleRequest('mobility', path, schema, options)

/** A place on Google Maps, in a new tab. */
export const mapLink = ({ latitude, longitude }: { latitude: number; longitude: number }) =>
  `https://www.google.com/maps?q=${latitude},${longitude}`
export const serviceNames: Record<string, string> = { ride: 'Ride', parcel: 'Parcel', outstation: 'Outstation' }

import type { Point } from '@/core/location/geo'
import { measureRoute } from '@/core/location/route'

/** The way by road. Google refuses a place with more than coordinates, and ours also have an address. */
export const roadThrough = (places: Point[]) =>
  measureRoute(places.map(({ latitude, longitude }) => ({ latitude, longitude })))

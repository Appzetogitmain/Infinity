import { z } from 'zod'
import { foundPlaceSchema } from '@shared/contracts/places'
import { api } from '../../../../api'
import { placeAt } from '../../../../PlaceSearch'
import { toDelivery, toFields } from '../../../../places'

/** Places for the pages, from the Infinity server, so no map key is in these files. */
export type Place = { lat: number; lng: number; address: string; city: string; state: string; pincode: string }

export const reverseGeocode = async (lat: number, lng: number): Promise<Place> => {
  const place = await placeAt({ latitude: lat, longitude: lng })
  const { city, pincode } = toDelivery(place)
  return { lat, lng, address: [place.name, place.address].filter(Boolean).join(', '), city, state: '', pincode }
}

// A search already says where each place is.
const found = new Map<string, Place>()
export const searchPlaces = async (input: string, near = { lat: 22.6, lng: 78.9 }) => {
  if (input.trim().length < 3) return []
  const list = await api(`/places?q=${encodeURIComponent(input.trim())}&latitude=${near.lat}&longitude=${near.lng}`, z.array(foundPlaceSchema))
  return list.map((p) => {
    const text = [p.name, p.address].filter(Boolean).join(', ')
    const { city, pincode } = toFields(p.address)
    const id = `${p.latitude},${p.longitude}`
    found.set(id, { lat: p.latitude, lng: p.longitude, address: text, city, state: '', pincode })
    return { id, text }
  })
}

export const placeDetails = async (id: string): Promise<Place> => {
  const place = found.get(id)
  if (!place) throw new Error('Could not load that address')
  return place
}

export type Route = { path: { lat: number; lng: number }[]; meters: number; metersText: string; seconds: number; secondsText: string }
/** The straight way. The road is not asked for, so the time is a guess at 20 km an hour. */
export const drivingRoute = async (a: { lat: number; lng: number }, b: { lat: number; lng: number }): Promise<Route> => {
  const rad = Math.PI / 180
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad)
  const y = (b.lat - a.lat) * rad
  const meters = Math.round(Math.hypot(x, y) * 6_371_000 * 1.3)
  const seconds = Math.round((meters / 20_000) * 3600)
  return { path: [a, b], meters, metersText: `${(meters / 1000).toFixed(1)} km`, seconds, secondsText: `${Math.max(1, Math.round(seconds / 60))} mins` }
}

/**
 * Which pictures the map draws: Google's, through a session of its Map Tiles API, or without one
 * those of OpenStreetMap. No screens and no requests here.
 */
export type GoogleMap = { key: string; session: string; expiresAt: number }

const GOOGLE = 'https://tile.googleapis.com'
const query = (values: Record<string, string | number>) =>
  Object.entries(values)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join('&')

export const sessionUrl = (key: string) => `${GOOGLE}/v1/createSession?${query({ key })}`
export const sessionRequest = { language: 'en-IN', mapType: 'roadmap', region: 'IN' }

/** The session of Google's answer. Nothing when Google refused or sent something else. */
export function readSession(key: string, answer: unknown): GoogleMap | undefined {
  const { session, expiry } = (answer ?? {}) as { session?: unknown; expiry?: unknown }
  const expiresAt = Number(expiry) * 1000 // Google gives seconds, as text
  return typeof session === 'string' && session && expiresAt > 0 ? { expiresAt, key, session } : undefined
}

/** A session is used again while it belongs to the key of now and lasts another hour. */
export const isUsable = (google: GoogleMap | undefined, key: string, now: number) =>
  google?.key === key && typeof google.session === 'string' && google.expiresAt - now > 3_600_000

/** The picture of one square, `tile` being "zoom/column/row". */
export const tileUrl = (google: GoogleMap | undefined, tile: string) =>
  google
    ? `${GOOGLE}/v1/2dtiles/${tile}?${query({ session: google.session, key: google.key })}`
    : `https://tile.openstreetmap.org/${tile}.png`

/**
 * Asks who must be credited for the map of this area. The edges are rounded outwards, so moving
 * the map a little asks nothing new.
 */
export function viewportUrl(
  google: GoogleMap,
  { zoom, north, south, east, west }: { zoom: number; north: number; south: number; east: number; west: number }
) {
  const edge = (value: number, round: (n: number) => number, most: number) =>
    Math.max(-most, Math.min(most, round(value * 10) / 10))
  return `${GOOGLE}/tile/v1/viewport?${query({
    session: google.session,
    key: google.key,
    zoom: Math.round(zoom),
    north: edge(north, Math.ceil, 89.9),
    south: edge(south, Math.floor, 89.9),
    east: edge(east, Math.ceil, 179.9),
    west: edge(west, Math.floor, 179.9),
  })}`
}

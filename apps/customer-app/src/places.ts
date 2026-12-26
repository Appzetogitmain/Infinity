import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'

export type Point = { latitude: number; longitude: number }
/** `full` is the address as it was found, with the pincode. */
export type Place = Point & { name: string; address: string; full?: string }
export type Spot = Point & { name: string; metres: number }

/** An address the user saved. */
export type Address = Place & {
  id: string
  label: 'Home' | 'Work' | 'Other'
  details: string // floor, flat, tower
  receiver: { name: string; phone: string }
}

/** What to call a place in one or two words. */
export const titleOf = (place: Place | Address) =>
  'label' in place && place.label !== 'Other' ? place.label : place.name

/** A place in one line, the street first. */
export const lineOf = ({ name, address }: Place) => [name, address].filter(Boolean).join(', ')

/** An address up to the building, for a header: its first three parts, each once. */
export const upToBuilding = (line: string) => [...new Set(line.split(',').map((part) => part.trim()).filter(Boolean))].slice(0, 3).join(', ')

const plusCode = /^[2-9CFGHJMPQRVWX]{4,8}\+[2-9CFGHJMPQRVWX]{2,3}\s*/

const partOfHouse = /\b(block|door|flat|floor|gate|house|office|plot|room|shop|unit|wing)\b/gi

/** Splits the full address of a point into its name and the rest, without codes and the country. */
export function toPlace(line: string, { latitude, longitude }: Point): Place {
  const parts = line
    .split(',')
    .map((part) =>
      part
        .trim()
        .replace(plusCode, '')
        .replace(/\s*\b\d{6}$/, '')
    )
    .filter((part, i, all) => part && part !== 'India' && all.indexOf(part) === i)
  // "12/3", "Block" or "3rd floor" says nothing without the building or the street behind it.
  const end = parts.findIndex((part) => /[a-z]{3}/i.test(part.replace(partOfHouse, ''))) + 1 || 2
  return {
    name: parts.slice(0, end).join(', '),
    address: parts.slice(end).join(', '),
    full: line,
    latitude,
    longitude,
  }
}

/** The place at `line`, under the name people know it by, such as the one of a shop. */
export function named(name: string, line: string, point: Point): Place {
  const place = toPlace(line, point)
  const address = [place.name, place.address].filter((part) => part && part !== name).join(', ')
  return { ...place, name, address }
}

/**
 * What an address form asks for, read from a full address such as "RNT Marg, Indore, Madhya Pradesh
 * 452001, India". Empty where the address does not say it.
 */
export function toFields(full: string) {
  const parts = full
    .split(',')
    .map((part) => part.trim().replace(plusCode, ''))
    .filter((part) => part && part !== 'India')
  const coded = parts.findIndex((part) => /\b[1-9]\d{5}$/.test(part))
  const last = parts.length - 1
  // The code stands behind the state, which comes after the city. Rarely it stands behind the city.
  const city = coded === -1 || coded === last ? last - 1 : coded
  return {
    line: parts.slice(0, Math.max(city, 0)).join(', '),
    city: (parts[city] ?? '').replace(/\s*\b\d{6}$/, ''),
    pincode: parts[coded]?.slice(-6) ?? '',
  }
}

/** A place as an address to deliver to. City and pincode are empty where the place does not say them. */
export function toDelivery(place: Place | Address) {
  const { latitude, longitude, name, full = '' } = place
  const { line, city, pincode } = toFields(full)
  const details = 'details' in place ? place.details : ''
  // The name of a shop is not always part of its address.
  const parts = [details, line.includes(name) ? '' : name, line]
  return {
    label: titleOf(place).slice(0, 40),
    line: parts.filter(Boolean).join(', ').slice(0, 200),
    landmark: '',
    city,
    pincode,
    location: { latitude, longitude },
  }
}

/** So many metres from a saved address, the phone is at it. The address says more than the street, such as the flat. */
export const AT_HOME = 60

export function metresBetween(a: Point, b: Point) {
  const rad = Math.PI / 180
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad)
  return 6371000 * Math.hypot(x, (b.latitude - a.latitude) * rad)
}

export const showDistance = (metres: number) =>
  metres < 995 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`

// OpenFreeMap: free for apps like this one, without a key. The map shows the same places.
const PLANET = 'https://tiles.openfreemap.org/planet'
const ZOOM = 14 // a tile is about 2 km wide and has every place in it
const EDGE = 0.15 // of a tile. So close to its edge, the next tile is needed too.

/** The one, two or four tiles around a point. */
export function tilesAround({ latitude, longitude }: Point) {
  const n = 2 ** ZOOM
  const x = ((longitude + 180) / 360) * n
  const y = ((1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2) * n
  const both = (at: number) => [...new Set([Math.floor(at - EDGE), Math.floor(at + EDGE)])]
  return both(x).flatMap((column) => both(y).map((row) => ({ x: column, y: row })))
}

type Named = Point & { name: string }

/** Every place with a name in one tile. */
export function readTile(data: ArrayBuffer, x: number, y: number): Named[] {
  const layer = new VectorTile(new Pbf(new Uint8Array(data))).layers.poi
  return Array.from({ length: layer?.length ?? 0 }, (_, i) => layer!.feature(i)).flatMap((spot) => {
    const name = spot.properties['name:latin'] || spot.properties.name
    const { geometry } = spot.toGeoJSON(x, y, ZOOM)
    if (!name || geometry.type !== 'Point') return []
    const [longitude, latitude] = geometry.coordinates as [number, number]
    return [{ name: String(name), latitude, longitude }]
  })
}

const loaded = new Map<string, Promise<Named[]>>()

async function loadTile(x: number, y: number) {
  const get = async (url: string) => {
    const answer = await fetch(url)
    if (!answer.ok) throw new Error(`${url}: ${answer.status}`)
    return answer
  }
  const { tiles } = (await (await get(PLANET)).json()) as { tiles: [string] }
  const url = tiles[0].replace('{z}', `${ZOOM}`).replace('{x}', `${x}`).replace('{y}', `${y}`)
  return readTile(await (await get(url)).arrayBuffer(), x, y)
}

/** Places with a name within about 2 km, the nearest first. */
export async function nearby(from: Point): Promise<Spot[]> {
  const tiles = await Promise.all(
    tilesAround(from).map(({ x, y }) => {
      const key = `${x}/${y}`
      const tile = loaded.get(key) ?? loadTile(x, y)
      loaded.set(key, tile)
      tile.catch(() => loaded.delete(key)) // so that the next time tries again
      return tile
    })
  )
  const seen = new Set<string>()
  return tiles
    .flat()
    .map((spot) => ({ ...spot, metres: metresBetween(from, spot) }))
    .sort((a, b) => a.metres - b.metres)
    .filter(({ name }) => !seen.has(name) && seen.add(name))
}

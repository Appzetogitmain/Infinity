import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'

export type Point = { latitude: number; longitude: number }
export type Place = Point & { name: string; address: string }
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

const plusCode = /^[2-9CFGHJMPQRVWX]{4,8}\+[2-9CFGHJMPQRVWX]{2,3}\s*/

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
  // A house number says nothing without its street.
  const end = /[a-z]{3}/i.test(parts[0] ?? '') ? 1 : 2
  return {
    name: parts.slice(0, end).join(', '),
    address: parts.slice(end).join(', '),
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

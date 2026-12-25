/** The maths of the map, without any screen. */
export type Point = { latitude: number; longitude: number }
export type View = { center: Point; zoom: number }

/** The points of a road in Google's encoding. What cannot be read gives no points. */
export function decodePolyline(text: string): Point[] {
  const points: Point[] = []
  const at = [0, 0]
  let i = 0
  while (i < text.length) {
    for (const axis of [0, 1]) {
      let value = 0
      let shift = 0
      let byte: number
      do {
        if (i >= text.length) return points
        byte = text.charCodeAt(i++) - 63
        value |= (byte & 31) << shift
        shift += 5
      } while (byte >= 32)
      at[axis]! += value & 1 ? ~(value >> 1) : value >> 1
    }
    points.push({ latitude: at[0]! / 1e5, longitude: at[1]! / 1e5 })
  }
  return points
}

type Size = { width: number; height: number }

const TILE = 256
const MIN_ZOOM = 4
const MAX_ZOOM = 18
export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))

/** Where a place is on a flat world map at this zoom, in pixels. */
export function toWorld({ latitude, longitude }: Point, zoom: number) {
  const size = TILE * 2 ** zoom
  const sin = Math.sin((latitude * Math.PI) / 180)
  return { x: ((longitude + 180) / 360) * size, y: (0.5 - Math.atanh(sin) / (2 * Math.PI)) * size }
}

export function fromWorld({ x, y }: { x: number; y: number }, zoom: number): Point {
  const size = TILE * 2 ** zoom
  return {
    latitude: (Math.asin(Math.tanh((0.5 - y / size) * 2 * Math.PI)) * 180) / Math.PI,
    longitude: (x / size) * 360 - 180,
  }
}

/** The view after the finger moved the map by this many pixels. */
export function moved({ center, zoom }: View, x: number, y: number, toZoom = zoom): View {
  const at = toWorld(center, zoom)
  return { center: fromWorld({ x: at.x - x, y: at.y - y }, zoom), zoom: clampZoom(toZoom) }
}

/** Shows all these places with some space around them. */
export function fitTo(points: Point[], { width, height }: Size, space = 56): View {
  const flat = points.map((point) => toWorld(point, 0))
  const xs = flat.map(({ x }) => x)
  const ys = flat.map(({ y }) => y)
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const scale = Math.min(
    Math.max(40, width - 2 * space) / Math.max(right - left, 1e-9),
    Math.max(40, height - 2 * space) / Math.max(bottom - top, 1e-9)
  )
  return {
    center: fromWorld({ x: (left + right) / 2, y: (top + bottom) / 2 }, 0),
    zoom: Math.min(15.5, clampZoom(Math.log2(scale))),
  }
}

/** The square pictures that cover the screen, and where each one goes. */
export function tilesOf({ center, zoom }: View, { width, height }: Size) {
  const z = Math.round(zoom)
  const size = TILE * 2 ** (zoom - z)
  const middle = toWorld(center, zoom)
  const [left, top] = [middle.x - width / 2, middle.y - height / 2]
  const tiles = []
  for (let x = Math.floor(left / size); x * size < left + width; x++) {
    for (let y = Math.floor(top / size); y * size < top + height; y++) {
      if (y < 0 || y >= 2 ** z) continue
      const column = ((x % 2 ** z) + 2 ** z) % 2 ** z
      tiles.push({ key: `${z}/${column}/${y}`, left: x * size - left, top: y * size - top, size })
    }
  }
  return tiles
}

/** The edges of what is on the screen. */
export function boundsOf({ center, zoom }: View, { width, height }: Size) {
  const at = toWorld(center, zoom)
  const topLeft = fromWorld({ x: at.x - width / 2, y: at.y - height / 2 }, zoom)
  const bottomRight = fromWorld({ x: at.x + width / 2, y: at.y + height / 2 }, zoom)
  return { east: bottomRight.longitude, north: topLeft.latitude, south: bottomRight.latitude, west: topLeft.longitude, zoom }
}

export function onScreen(point: Point, { center, zoom }: View, { width, height }: Size) {
  const [at, middle] = [toWorld(point, zoom), toWorld(center, zoom)]
  return { left: at.x - middle.x + width / 2, top: at.y - middle.y + height / 2 }
}

/** The straight pieces of a road on the screen. Points closer than `apart` pixels are left out. */
export function piecesOf(road: Point[], view: View, size: Size, apart = 6) {
  const dots: { left: number; top: number }[] = []
  road.forEach((point, i) => {
    const dot = onScreen(point, view, size)
    const last = dots.at(-1)
    if (!last || i === road.length - 1 || Math.hypot(dot.left - last.left, dot.top - last.top) >= apart) dots.push(dot)
  })
  const near = ({ left, top }: { left: number; top: number }) =>
    left > -size.width && left < 2 * size.width && top > -size.height && top < 2 * size.height
  return dots.slice(1).flatMap((to, i) => {
    const from = dots[i]!
    if (!near(from) && !near(to)) return []
    const length = Math.hypot(to.left - from.left, to.top - from.top)
    const angle = Math.atan2(to.top - from.top, to.left - from.left)
    return [{ angle, left: (from.left + to.left) / 2, length, top: (from.top + to.top) / 2 }]
  })
}

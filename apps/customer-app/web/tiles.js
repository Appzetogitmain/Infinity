/** Which map pictures cover the preview, and where a place is on them. Zoom levels are those of 256-pixel tiles. */

const TILE = 256
const MIN_ZOOM = 4
const MAX_ZOOM = 18
export const clampZoom = (zoom) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom))

/** Where a place is on a flat world map at this zoom, in pixels. */
export function toWorld({ latitude, longitude }, zoom) {
  const size = TILE * 2 ** zoom
  const sin = Math.sin((latitude * Math.PI) / 180)
  return { x: ((longitude + 180) / 360) * size, y: (0.5 - Math.atanh(sin) / (2 * Math.PI)) * size }
}

export function fromWorld({ x, y }, zoom) {
  const size = TILE * 2 ** zoom
  return {
    latitude: (Math.asin(Math.tanh((0.5 - y / size) * 2 * Math.PI)) * 180) / Math.PI,
    longitude: (x / size) * 360 - 180,
  }
}

/** The view after the finger moved the map by this many pixels. */
export function moved({ center, zoom }, x, y, toZoom = zoom) {
  const at = toWorld(center, zoom)
  return { center: fromWorld({ x: at.x - x, y: at.y - y }, zoom), zoom: clampZoom(toZoom) }
}

/** Shows all these places with some space around them. */
export function fitTo(points, { width, height }, space = 56) {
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
    zoom: clampZoom(Math.log2(scale)),
  }
}

/** The square pictures that cover the screen, and where each one goes. */
export function tilesOf({ center, zoom }, { width, height }) {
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

export function onScreen(point, { center, zoom }, { width, height }) {
  const [at, middle] = [toWorld(point, zoom), toWorld(center, zoom)]
  return { left: at.x - middle.x + width / 2, top: at.y - middle.y + height / 2 }
}

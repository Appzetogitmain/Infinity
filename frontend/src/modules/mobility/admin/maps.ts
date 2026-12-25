/* Google's map and the free map for the admin. Both draw the same shapes. */
export type Point = { latitude: number; longitude: number }
export type Shape = { id: string; name: string; polygon: Point[] }
export type Dot = Point & { id: string; label: string; tone?: 'busy' | 'free' | 'heat' }
/** Draws these instead of what was there, and shows all of them. */
export type Paint = (zones: Shape[], dots: Dot[]) => void
type Opened = { paint: Paint; close: () => void }

/** Shown while there is nothing on the map. */
const INDORE = { lat: 22.7196, lng: 75.8577 }
const CITY_ZOOM = 12
const PATIENCE_MS = 10_000

const ZONE = { line: '#0284C7', fill: '#0EA5E9' }
const tones = {
  free: { color: '#10B981', edge: '#FFFFFF', opacity: 1, size: 7 },
  busy: { color: '#F59E0B', edge: '#FFFFFF', opacity: 1, size: 7 },
  heat: { color: '#EF4444', edge: '#EF4444', opacity: 0.3, size: 12 },
}
const at = ({ latitude, longitude }: Point) => ({ lat: latitude, lng: longitude })

let script: Promise<void> | undefined
let isRefused = false
const onRefused = new Set<() => void>()

/** Google's script can be on a page only once. */
function loadGoogle(key: string) {
  script ??= new Promise<void>((resolve, reject) => {
    const page = window as unknown as Record<string, () => void>
    page.onGoogleMap = () => resolve()
    // Google calls this when it does not accept the key for this website.
    page.gm_authFailure = () => {
      isRefused = true
      onRefused.forEach((tell) => tell())
    }
    const tag = document.createElement('script')
    tag.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, callback: 'onGoogleMap', loading: 'async', region: 'IN', v: 'quarterly' })}`
    tag.async = true
    tag.onerror = () => reject(new Error('Google Maps did not load.'))
    setTimeout(() => reject(new Error('Google Maps did not answer.')), PATIENCE_MS)
    document.head.append(tag)
  })
  return script
}

/** `onFail` may also come later: Google checks the key after the map was drawn. */
export async function openGoogle(box: HTMLElement, key: string, onFail: () => void): Promise<Opened> {
  await loadGoogle(key)
  if (isRefused) throw new Error('Google Maps does not accept the key.')
  onRefused.add(onFail)
  const map = new google.maps.Map(box, { center: INDORE, zoom: CITY_ZOOM, clickableIcons: false, streetViewControl: false, gestureHandling: 'cooperative' })
  let drawn: (google.maps.Polygon | google.maps.Marker)[] = []
  const spot = (tone: (typeof tones)['free']) => ({
    path: google.maps.SymbolPath.CIRCLE, scale: tone.size, fillColor: tone.color, fillOpacity: tone.opacity, strokeColor: tone.edge,
    strokeOpacity: tone.opacity, strokeWeight: 2,
  })
  const paint: Paint = (zones, dots) => {
    drawn.forEach((shape) => shape.setMap(null))
    drawn = [
      ...zones.map(({ polygon }) => new google.maps.Polygon({
        map, paths: polygon.map(at), strokeColor: ZONE.line, strokeWeight: 2, fillColor: ZONE.fill, fillOpacity: 0.12, clickable: false,
      })),
      ...zones.flatMap(({ name, polygon: [corner] }) => corner && name ? [new google.maps.Marker({
        map, position: at(corner), clickable: false, label: { text: name, color: '#075985', fontWeight: '600' }, icon: { ...spot(tones.free), scale: 0 },
      })] : []),
      ...dots.map(({ label, tone = 'free', ...point }) => new google.maps.Marker({ map, position: at(point), title: label, icon: spot(tones[tone]) })),
    ]
    const all = [...zones.flatMap(({ polygon }) => polygon), ...dots]
    if (!all.length) return
    const bounds = new google.maps.LatLngBounds()
    all.forEach((point) => bounds.extend(at(point)))
    map.fitBounds(bounds, 40)
    // One place alone would be shown from very near.
    google.maps.event.addListenerOnce(map, 'idle', () => (map.getZoom() ?? 0) > 16 && map.setZoom(16))
  }
  return {
    paint,
    close: () => {
      onRefused.delete(onFail)
      box.replaceChildren()
    },
  }
}

export async function openFree(box: HTMLElement): Promise<Opened> {
  const [{ default: L }] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
  const map = L.map(box, { center: INDORE, zoom: CITY_ZOOM, scrollWheelZoom: false })
  // OpenStreetMap asks to be told which website shows its map.
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map)
  const drawn = L.layerGroup().addTo(map)
  // Names come from people, so they are never read as HTML.
  const words = (text: string) => Object.assign(document.createElement('span'), { textContent: text })
  const paint: Paint = (zones, dots) => {
    drawn.clearLayers()
    for (const { name, polygon } of zones) {
      const shape = L.polygon(polygon.map(at), { color: ZONE.line, weight: 2, fillColor: ZONE.fill, fillOpacity: 0.12 }).addTo(drawn)
      if (name && polygon.length) shape.bindTooltip(words(name), { permanent: true, direction: 'center' })
    }
    for (const { label, tone = 'free', ...point } of dots) {
      const { color, edge, opacity, size } = tones[tone]
      L.circleMarker(at(point), { radius: size, color: edge, opacity, weight: 2, fillColor: color, fillOpacity: opacity }).bindTooltip(words(label)).addTo(drawn)
    }
    const all = [...zones.flatMap(({ polygon }) => polygon), ...dots]
    if (all.length) map.fitBounds(L.latLngBounds(all.map(at)), { padding: [40, 40], maxZoom: 16 })
  }
  return { paint, close: () => void map.remove() }
}

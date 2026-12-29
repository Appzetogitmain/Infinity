import { useEffect, useRef, useState } from 'react'
import type * as Leaflet from 'leaflet'

export type Point = { latitude: number; longitude: number }
export type Shape = { id: string; name: string; polygon: Point[]; tone?: string }
export type Dot = Point & { id: string; label: string; tone: keyof typeof tones }

const tones = { online: '#10B981', offline: '#94A3B8', job: '#F59E0B', heat: '#EF4444', done: '#10B981', lost: '#7C3AED', pick: '#2563EB' }
const INDIA: [number, number] = [22.72, 75.86]
const at = ({ latitude, longitude }: Point): [number, number] => [latitude, longitude]
const words = (text: string) => Object.assign(document.createElement('span'), { textContent: text })

type Opened = { L: typeof Leaflet; map: Leaflet.Map; drawn: Leaflet.LayerGroup }

/** Zones and places on the free map. `onTap` gives the place that was clicked, to draw a zone or to choose an address. */
export function MapBox({ shapes = [], dots = [], onTap, keep = false }: {
  shapes?: Shape[]
  dots?: Dot[]
  onTap?: (point: Point) => void
  /** Do not move the map when what is drawn changes, such as while drawing. */
  keep?: boolean
}) {
  const box = useRef<HTMLDivElement>(null)
  const [opened, setOpened] = useState<Opened>()
  const [failed, setFailed] = useState(false)
  const tap = useRef(onTap)
  const wasFitted = useRef(false)
  useEffect(() => {
    tap.current = onTap
  }, [onTap])

  useEffect(() => {
    let map: Leaflet.Map | undefined
    let isGone = false
    Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(
      ([module]) => {
        if (isGone || !box.current) return
        const L = module.default ?? module
        map = L.map(box.current).setView(INDIA, 5)
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          // OpenStreetMap asks to be told which website shows its map.
          referrerPolicy: 'strict-origin-when-cross-origin',
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(map)
        map.on('click', (e) => tap.current?.({ latitude: e.latlng.lat, longitude: e.latlng.lng }))
        setOpened({ L, drawn: L.layerGroup().addTo(map), map })
      },
      () => setFailed(true)
    )
    return () => {
      isGone = true
      map?.remove()
    }
  }, [])

  // Pages build these lists again on every render. Only a real change draws again.
  const shown = JSON.stringify({ shapes, dots })
  useEffect(() => {
    if (!opened) return
    const { L, map, drawn } = opened
    const now = JSON.parse(shown) as { shapes: Shape[]; dots: Dot[] }
    drawn.clearLayers()
    for (const { name, polygon, tone = '#0284C7' } of now.shapes) {
      const shape = L.polygon(polygon.map(at), { color: tone, fillOpacity: 0.12, weight: 2 }).addTo(drawn)
      if (name && polygon.length > 2) shape.bindTooltip(words(name), { direction: 'center', permanent: true })
    }
    for (const { label, tone, ...point } of now.dots) {
      const isHeat = tone === 'heat' || tone === 'done' || tone === 'lost'
      L.circleMarker(at(point), { color: '#FFFFFF', fillColor: tones[tone], fillOpacity: isHeat ? 0.4 : 1, opacity: isHeat ? 0 : 1, radius: isHeat ? 12 : 8, weight: 2 })
        .bindTooltip(words(label))
        .addTo(drawn)
    }
    const all = [...now.shapes.flatMap(({ polygon }) => polygon), ...now.dots]
    if (all.length && !(keep && wasFitted.current)) {
      map.fitBounds(L.latLngBounds(all.map(at)), { maxZoom: 15, padding: [40, 40] })
      wasFitted.current = true
    }
  }, [opened, shown, keep])

  return (
    <div>
      {/* Its own layer, so the controls of the map stay below the menus of the page. */}
      <div ref={box} role="region" aria-label="Map" className="isolate h-[55vh] min-h-80 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100" />
      {failed && <p className="mt-2 text-sm text-slate-500">The map did not load. Check your internet connection.</p>}
    </div>
  )
}

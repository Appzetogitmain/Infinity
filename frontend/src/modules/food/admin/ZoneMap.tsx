/* What the zone screens share: their header and the Google map that zones are seen and drawn on. */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, MapPin, Search } from 'lucide-react'
import { polygonCentre, type ZonePoint } from '@shared/contracts/food/zones'
import { loadGoogle } from '../../../shell/googleMaps'

export const zoneCard = 'rounded-lg border border-slate-200 bg-white shadow-sm'
export const zoneInput =
  'w-full rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-normal text-slate-900 outline-none focus:ring-2 focus:ring-blue-500'
/** Add the colour, such as `${zoneButton} bg-blue-600 hover:bg-blue-700`. */
export const zoneButton = 'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50'

export function ZoneHeader({ title, note, onBack, tone = 'bg-red-500', children }: {
  title: string
  note: string
  onBack?: () => void
  tone?: string
  children?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        {onBack && (
          <button type="button" aria-label="Back to zones" onClick={onBack} className="rounded-lg p-2 text-slate-600 hover:bg-slate-200">
            <ArrowLeft className="size-5" />
          </button>
        )}
        <span className={`flex size-10 shrink-0 items-center justify-center rounded-lg text-white ${tone}`}>
          <MapPin className="size-5" />
        </span>
        <div>
          <h2 className="text-2xl font-bold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-600">{note}</p>
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

/* ---------- The Google map ---------- */

export type MapZone = { id: string; name: string; polygon: ZonePoint[]; color: string; details?: string[] }
export type MapMark = { id: string; name: string; location: ZonePoint; details?: string[] }
export type Draft = {
  points: ZonePoint[]
  /** Given when the corners can be dragged, added on an edge and taken away. */
  onEdit?: (points: ZonePoint[]) => void
  /** Given while a click on the map means a place for the zone. */
  onClick?: (place: ZonePoint) => void
  /** The corners show as dots: while they are being clicked one by one. */
  hasDots?: boolean
}

const INDIA = { lat: 20.5937, lng: 78.9629 }
const DRAFT = '#9333ea'
const at = ({ latitude, longitude }: ZonePoint) => ({ lat: latitude, lng: longitude })
const toPoint = (place: google.maps.LatLng): ZonePoint => ({ latitude: Number(place.lat().toFixed(6)), longitude: Number(place.lng().toFixed(6)) })
const dot = (color: string, scale: number) => ({ path: google.maps.SymbolPath.CIRCLE, scale, fillColor: color, fillOpacity: 1, strokeColor: '#ffffff', strokeWeight: 2 })

/** What a click shows. Names come from people, so they are never read as HTML. */
function words(title: string, lines: string[]) {
  const holder = document.createElement('div')
  holder.className = 'space-y-1 p-1 text-xs text-slate-600'
  holder.append(
    Object.assign(document.createElement('p'), { textContent: title, className: 'text-sm font-semibold text-slate-900' }),
    ...lines.map((line) => Object.assign(document.createElement('p'), { textContent: line })),
  )
  return holder
}

function useGoogleMap(mapKey: string, onFail: () => void) {
  const box = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<google.maps.Map>()
  const fail = useRef(onFail)
  useEffect(() => {
    fail.current = onFail
  })
  useEffect(() => {
    const holder = box.current
    if (!holder) return
    const inner = Object.assign(document.createElement('div'), { className: 'h-full w-full' })
    holder.append(inner)
    let isGone = false
    loadGoogle(mapKey).then(
      () => {
        if (isGone) return
        setMap(new google.maps.Map(inner, {
          center: INDIA, zoom: 5, clickableIcons: false, streetViewControl: false, gestureHandling: 'greedy', mapTypeControl: true,
          mapTypeControlOptions: { position: google.maps.ControlPosition.TOP_RIGHT, mapTypeIds: ['roadmap', 'satellite'] },
        }))
      },
      () => !isGone && fail.current(),
    )
    return () => {
      isGone = true
      inner.remove()
      setMap(undefined)
    }
  }, [mapKey])
  return { box, map }
}

/** The zones and restaurants that stay as they are while a zone is drawn. */
function useShapes(map: google.maps.Map | undefined, zones: MapZone[], marks: MapMark[]) {
  useEffect(() => {
    if (!map) return
    const popup = new google.maps.InfoWindow()
    const drawn: (google.maps.Polygon | google.maps.Marker)[] = []
    const show = (title: string, details: string[], position: google.maps.LatLng | google.maps.LatLngLiteral) => {
      popup.setContent(words(title, details))
      popup.setPosition(position)
      popup.open(map)
    }
    for (const { name, polygon, color, details } of zones) {
      const shape = new google.maps.Polygon({
        map, paths: polygon.map(at), strokeColor: color, strokeWeight: 2, fillColor: color, fillOpacity: 0.15, clickable: !!details,
      })
      if (details) shape.addListener('click', (event: google.maps.MapMouseEvent) => event.latLng && show(name, details, event.latLng))
      drawn.push(shape)
      const centre = polygonCentre(polygon)
      if (centre) {
        drawn.push(new google.maps.Marker({
          map, position: at(centre), clickable: false, label: { text: name, color: '#0f172a', fontWeight: '600' },
          icon: { ...dot(color, 0), strokeOpacity: 0 },
        }))
      }
    }
    for (const { name, location, details } of marks) {
      const mark = new google.maps.Marker({ map, position: at(location), title: name, icon: dot('#ef4444', 6), zIndex: 1000 })
      if (details) mark.addListener('click', () => show(name, details, at(location)))
      drawn.push(mark)
    }
    return () => {
      popup.close()
      drawn.forEach((shape) => shape.setMap(null))
    }
  }, [map, zones, marks])
}

/** The zone being drawn or shown, in purple. */
function useDraft(map: google.maps.Map | undefined, draft: Draft | undefined) {
  const latest = useRef(draft)
  useEffect(() => {
    latest.current = draft
  })
  const points = draft?.points
  const isEditable = !!draft?.onEdit
  const isClicked = !!draft?.onClick
  const hasDots = !!draft?.hasDots

  useEffect(() => {
    if (!map || !points?.length) return
    const shape = new google.maps.Polygon({
      map, paths: points.map(at), strokeColor: DRAFT, strokeWeight: 3, fillColor: DRAFT, fillOpacity: 0.3,
      editable: isEditable, clickable: !isClicked, zIndex: 3,
    })
    const path = shape.getPath()
    const tell = () => latest.current?.onEdit?.(path.getArray().map(toPoint))
    const listeners = isEditable
      ? [
          ...['set_at', 'insert_at', 'remove_at'].map((change) => google.maps.event.addListener(path, change, tell)),
          // A right-click on a corner takes it away.
          shape.addListener('contextmenu', (event: google.maps.PolyMouseEvent) => event.vertex !== undefined && path.removeAt(event.vertex)),
        ]
      : []
    const dots = hasDots
      ? points.map((point, index) => new google.maps.Marker({ map, position: at(point), icon: dot(DRAFT, 7), clickable: false, title: `Point ${index + 1}` }))
      : []
    return () => {
      listeners.forEach((listener) => listener.remove())
      dots.forEach((mark) => mark.setMap(null))
      shape.setMap(null)
    }
  }, [map, points, isEditable, isClicked, hasDots])

  useEffect(() => {
    if (!map || !isClicked) return
    map.setOptions({ draggableCursor: 'crosshair', disableDoubleClickZoom: true })
    const listener = map.addListener('click', (event: google.maps.MapMouseEvent) => event.latLng && latest.current?.onClick?.(toPoint(event.latLng)))
    return () => {
      listener.remove()
      map.setOptions({ draggableCursor: null, disableDoubleClickZoom: false })
    }
  }, [map, isClicked])
}

type Suggestion = google.maps.places.PlacePrediction

/** Finds a place by name as it is typed, with Google's suggestions, and takes the map there. */
function PlaceSearch({ map }: { map: google.maps.Map | undefined }) {
  const [text, setText] = useState('')
  /** What to look for. Empty after a place was chosen. */
  const [wanted, setWanted] = useState('')
  const [found, setFound] = useState<{ wanted: string; places: Suggestion[]; hasFailed?: boolean }>()
  /** Google counts the letters typed for one place as one search. */
  const session = useRef<google.maps.places.AutocompleteSessionToken>(undefined)

  useEffect(() => {
    const input = wanted.trim()
    if (input.length < 2 || !map) return
    let isGone = false
    const ask = async () => {
      const { AutocompleteSuggestion, AutocompleteSessionToken } = (await google.maps.importLibrary('places')) as google.maps.PlacesLibrary
      session.current ??= new AutocompleteSessionToken()
      const centre = map.getCenter()
      const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input, sessionToken: session.current, includedRegionCodes: ['in'],
        locationBias: centre && { center: centre, radius: 50_000 },
      })
      return suggestions.flatMap((one) => one.placePrediction ?? [])
    }
    const wait = setTimeout(() => {
      ask().then(
        (places) => !isGone && setFound({ wanted, places }),
        () => !isGone && setFound({ wanted, places: [], hasFailed: true }),
      )
    }, 250)
    return () => {
      isGone = true
      clearTimeout(wait)
    }
  }, [wanted, map])

  const isLooking = wanted.trim().length >= 2
  const shown = isLooking && found?.wanted === wanted ? found : undefined
  const choose = async (suggestion: Suggestion) => {
    setText(suggestion.mainText?.text ?? suggestion.text.text)
    setWanted('')
    session.current = undefined
    const place = suggestion.toPlace()
    await place.fetchFields({ fields: ['location'] })
    if (!place.location) return
    map?.panTo(place.location)
    map?.setZoom(15)
  }
  return (
    <div className="relative">
      <Search className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-400" />
      <input
        aria-label="Search location on map"
        placeholder="Search location on map..."
        autoComplete="off"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setWanted(e.target.value)
        }}
        // Enter must not save the zone.
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (shown?.places[0]) void choose(shown.places[0])
        }}
        className={`${zoneInput} pl-10`}
      />
      {isLooking && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          {shown?.places.map((suggestion) => (
            <li key={suggestion.placeId}>
              <button type="button" onClick={() => void choose(suggestion)} className="block w-full px-4 py-2 text-left hover:bg-slate-50">
                <span className="block text-sm font-medium text-slate-900">{suggestion.mainText?.text ?? suggestion.text.text}</span>
                <span className="block truncate text-xs text-slate-500">{suggestion.secondaryText?.text}</span>
              </button>
            </li>
          ))}
          {!shown?.places.length && (
            <li className="px-4 py-2 text-sm text-slate-500">
              {!shown ? 'Searching…' : shown.hasFailed ? 'Search does not answer. Move the map by hand.' : 'No place found.'}
            </li>
          )}
        </ul>
      )}
    </div>
  )
}

/**
 * A full Google map: drag to move, scroll to zoom, street or satellite view. It first shows `fitTo`.
 * `zones` and `marks` must be the same arrays between renders while they are the same.
 */
export function GoogleZoneMap({ mapKey, onFail, zones, marks, draft, fitTo, hasSearch = false, height = 'h-[600px]' }: {
  mapKey: string
  onFail: () => void
  zones: MapZone[]
  marks: MapMark[]
  draft?: Draft
  fitTo: ZonePoint[]
  hasSearch?: boolean
  height?: string
}) {
  const { box, map } = useGoogleMap(mapKey, onFail)
  const [first] = useState(fitTo)
  useEffect(() => {
    if (!map || !first.length) return
    const bounds = new google.maps.LatLngBounds()
    first.forEach((point) => bounds.extend(at(point)))
    map.fitBounds(bounds, 50)
    // One place alone would be shown from very near.
    google.maps.event.addListenerOnce(map, 'idle', () => (map.getZoom() ?? 0) > 16 && map.setZoom(16))
  }, [map, first])
  useShapes(map, zones, marks)
  useDraft(map, draft)
  return (
    <div className="space-y-4">
      {hasSearch && <PlaceSearch map={map} />}
      <div ref={box} role="region" aria-label="Google map" className={`${height} overflow-hidden rounded-lg bg-slate-100`} />
    </div>
  )
}

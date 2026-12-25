/* The map for the browser, drawn with free pictures of OpenStreetMap. It does what the app needs of the real one. */
import { createContext, useContext, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { View } from 'react-native-web'
import { clampZoom, fitTo, moved, onScreen, tilesOf, toWorld, fromWorld } from './tiles'

const MapView = createContext(null)
const SourceData = createContext(null)
const point = ([longitude, latitude]) => ({ latitude, longitude })
/** The real map counts its zoom for tiles of twice the size. */
const DEEPER = 1

export function Map({ style, children, onRegionDidChange, onRegionWillChange, onDidFinishLoadingStyle }) {
  const box = useRef(null)
  const drag = useRef(null)
  const [size, setSize] = useState({ height: 0, width: 0 })
  const [view, setView] = useState({ center: { latitude: 20.6, longitude: 78.9 }, zoom: 5 })
  const settle = useRef(null)

  useLayoutEffect(() => {
    const watch = new ResizeObserver(([{ contentRect: { height, width } }]) => setSize({ height, width }))
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    if (size.width) onDidFinishLoadingStyle?.({ nativeEvent: null })
    // Only once, like the real map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width > 0])

  const show = (next, userInteraction = false) => {
    setView(next)
    clearTimeout(settle.current)
    settle.current = setTimeout(() => {
      const { latitude, longitude } = next.center
      onRegionDidChange?.({ nativeEvent: { center: [longitude, latitude], userInteraction, zoom: next.zoom - DEEPER } })
    }, 250)
  }
  const start = () => onRegionWillChange?.({ nativeEvent: { userInteraction: true } })

  return (
    <MapView value={{ show, size, view }}>
      <View style={[{ backgroundColor: '#E8E6F1', overflow: 'hidden' }, style]}>
        <div
          onPointerDown={(e) => (drag.current = { view, x: e.clientX, y: e.clientY })}
          onPointerMove={(e) => {
            const from = drag.current
            if (!from || !e.buttons || Math.hypot(e.clientX - from.x, e.clientY - from.y) < 4) return
            if (!from.isMoving) start()
            from.isMoving = true
            show(moved(from.view, e.clientX - from.x, e.clientY - from.y), true)
          }}
          onPointerUp={() => (drag.current = null)}
          onWheel={(e) => {
            start()
            show({ ...view, zoom: clampZoom(view.zoom - Math.sign(e.deltaY) / 2) }, true)
          }}
          ref={box}
          style={{ inset: 0, overflow: 'hidden', position: 'absolute', touchAction: 'none' }}
        >
          {size.width > 0 &&
            tilesOf(view, size).map((tile) => (
              <img
                alt=""
                draggable={false}
                key={tile.key}
                src={`https://tile.openstreetmap.org/${tile.key}.png`}
                style={{ height: tile.size + 0.5, left: tile.left, position: 'absolute', top: tile.top, width: tile.size + 0.5 }}
              />
            ))}
          {size.width > 0 && children}
        </div>
      </View>
    </MapView>
  )
}

export function Camera({ ref, initialViewState }) {
  const { show, size, view } = useContext(MapView)
  const now = useRef(null)
  now.current = { show, size, view }

  const actions = useMemo(() => {
    /** The middle of the part that is not covered. */
    const shifted = (center, zoom, { top = 0, bottom = 0, left = 0, right = 0 } = {}) => {
      const at = toWorld(center, zoom)
      return { center: fromWorld({ x: at.x + (right - left) / 2, y: at.y + (bottom - top) / 2 }, zoom), zoom }
    }
    const to = ({ center, zoom, padding }) => {
      const next = zoom === undefined ? now.current.view.zoom : zoom + DEEPER
      now.current.show(shifted(center ? point(center) : now.current.view.center, next, padding))
    }
    return {
      easeTo: to,
      fitBounds([west, south, east, north], { padding = {} } = {}) {
        const { height, width } = now.current.size
        const { top = 0, bottom = 0, left = 0, right = 0 } = padding
        const corners = [{ latitude: south, longitude: west }, { latitude: north, longitude: east }]
        const { center, zoom } = fitTo(corners, { height: height - top - bottom, width: width - left - right }, 0)
        now.current.show(shifted(center, zoom, padding))
      },
      flyTo: to,
      jumpTo: to,
      zoomTo: (zoom) => to({ zoom }),
    }
  }, [])
  useImperativeHandle(ref, () => actions, [actions])
  useEffect(() => {
    if (initialViewState?.bounds) actions.fitBounds(initialViewState.bounds)
    else if (initialViewState?.center) actions.jumpTo(initialViewState)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

const anchors = { bottom: '-50%, -100%', center: '-50%, -50%', top: '-50%, 0' }
export function Marker({ lngLat, anchor = 'center', onPress, children }) {
  const { size, view } = useContext(MapView)
  return (
    <div
      onClick={() => onPress?.({ nativeEvent: {} })}
      style={{ ...onScreen(point(lngLat), view, size), position: 'absolute', transform: `translate(${anchors[anchor]})`, zIndex: 2 }}
    >
      {children}
    </div>
  )
}

export const GeoJSONSource = ({ data, children }) => <SourceData value={data}>{children}</SourceData>

export function Layer({ type, paint = {} }) {
  const { size, view } = useContext(MapView)
  const { geometry } = useContext(SourceData)
  const isFill = type === 'fill'
  const line = geometry.type === 'Polygon' ? geometry.coordinates[0] : geometry.coordinates
  const points = line.map((at) => onScreen(point(at), view, size)).map(({ left, top }) => `${left},${top}`).join(' ')
  return (
    <svg height={size.height} style={{ left: 0, pointerEvents: 'none', position: 'absolute', top: 0, zIndex: 1 }} width={size.width}>
      <polyline
        fill={isFill ? paint['fill-color'] : 'none'}
        fillOpacity={paint['fill-opacity']}
        points={points}
        stroke={isFill ? 'none' : paint['line-color']}
        strokeDasharray={paint['line-dasharray']?.map((part) => part * paint['line-width']).join(' ')}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={paint['line-width']}
      />
    </svg>
  )
}

export const UserLocation = () => null

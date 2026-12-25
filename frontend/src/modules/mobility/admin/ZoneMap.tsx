import { useEffect, useRef, useState } from 'react'
import { adminMapSchema } from '@shared/contracts/mobility'
import { api } from './api'
import { openFree, openGoogle, type Dot, type Paint, type Shape } from './maps'

/** Asked once for all maps. After an error the next map asks again. */
let asked: Promise<string | null> | undefined
const googleKey = () =>
  (asked ??= api('/map', adminMapSchema).then(
    ({ googleKey: key }) => key,
    () => {
      asked = undefined
      return null
    }
  ))

/** Zones and places on Google's map, or on the free map when Google's does not load. */
export function ZoneMap({ zones, dots = [] }: { zones: Shape[]; dots?: Dot[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [isRefused, setIsRefused] = useState(false)
  const [painter, setPainter] = useState<{ paint: Paint }>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    // Each map gets its own element, so one that opens late cannot draw into the next one.
    const inner = Object.assign(document.createElement('div'), { className: 'h-full w-full' })
    box.current?.append(inner)
    let isGone = false
    let close = () => {}
    const open = async () => {
      const key = isRefused ? null : await googleKey()
      if (isGone) return
      const map = key ? await openGoogle(inner, key, () => setIsRefused(true)) : await openFree(inner)
      if (isGone) return map.close()
      close = map.close
      setPainter({ paint: map.paint })
    }
    // Google's map that does not open makes place for the free one.
    open().catch(() => !isGone && (isRefused ? setFailed(true) : setIsRefused(true)))
    return () => {
      isGone = true
      close()
      inner.remove()
      setPainter(undefined)
    }
  }, [isRefused])

  // Pages build these lists again on every render. Only a real change moves the map.
  const shown = JSON.stringify({ zones: zones.filter(({ polygon }) => polygon.length), dots })
  useEffect(() => {
    const now = JSON.parse(shown) as { zones: Shape[]; dots: Dot[] }
    painter?.paint(now.zones, now.dots)
  }, [painter, shown])

  const isEmpty = !dots.length && !zones.some(({ polygon }) => polygon.length)
  return (
    <div>
      {/* Its own layer, so the controls of the map stay below the menus of the page. */}
      <div ref={box} role="region" aria-label="Map" className="isolate h-[60vh] min-h-80 w-full overflow-hidden rounded-xl border border-neutral-200 bg-neutral-100" />
      {(failed || isEmpty) && <p className="mt-2 text-sm text-neutral-500">{failed ? 'The map did not load. Check your internet connection.' : 'Nothing to show on the map yet.'}</p>}
    </div>
  )
}

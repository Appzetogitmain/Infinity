/** The end of the page: the vehicles drive off, and the road closes into the logo again. */
import { useEffect, useRef } from 'react'
import { isUpright, whileSeen } from './motion'
import { NAME, NAME_BOX } from './ribbon/logo'
import { Ribbon } from './ribbon/Ribbon'
import {
  MIDDLE,
  coilOf,
  ease,
  layoutOf,
  newLine,
  placeOn,
  shapeStage,
  type Coil,
  type Layout,
} from './ribbon/shapes'
import { Vehicle, drive, type VehicleType } from './Vehicle'

/** Screens of scrolling until the logo is closed. */
const CLOSING = 1.15
const CLOSING_UPRIGHT = 0.75
const convoy: VehicleType[] = ['auto', 'cab', 'bike']
/** Places in the convoy on upright screens, in widths of the screen: the same space between all, see landing.css. */
const spaced = [-0.33, 0, 0.315]

export function Ending({ links }: { links: { href: string; label: string }[] }) {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const lane = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = section.current
    const surface = canvas.current
    if (!root || !surface) return
    const ribbon = new Ribbon(surface)
    const line = newLine()
    let l: Layout | undefined
    let coil: Coil | undefined
    let isNarrow = false

    const draw = (at: number, seconds: number) => {
      const width = surface.clientWidth
      const height = surface.clientHeight
      if (!width || !height) return
      if (!l || !coil || l.width !== width || l.height !== height) {
        isNarrow = isUpright(width, height)
        l = {
          ...layoutOf(width, height, 84, height * 0.44, false),
          roadY: height * (isNarrow ? 0.7 : 0.42),
        }
        coil = coilOf(l)
        ribbon.resize(width, height)
        root.style.setProperty('--name', `${l.y + l.half * 0.56}px`)
      }
      const open = 1 - (isNarrow ? ease(at, 0.08, CLOSING_UPRIGHT) : ease(at, 0, CLOSING))
      shapeStage(line, l, coil, { open, active: 0, grown: 1, time: seconds, tiltX: 0, tiltY: 0 })
      ribbon.draw(line, seconds, { x: 0, y: l.band * 0.3 + open * 12, soft: 26, shade: 0.18 })
      root.style.setProperty('--closed', (1 - open).toFixed(4))
      if (!lane.current) return
      // The vehicles come in from the left while the road comes into view, and are gone before it bends.
      for (const [i, vehicle] of [...lane.current.children].entries()) {
        const share = isNarrow
          ? 0.5 + spaced[i]! + (at + 0.1) * 2.7
          : -0.64 + i * 0.36 + (at + 1) * 1.62
        const stop = MIDDLE + ((share - 0.5) * width) / l.gap
        const spot = placeOn(line, stop)
        drive(
          vehicle as HTMLElement,
          convoy[i]!,
          spot.x,
          spot.y + 6,
          Math.atan2(spot.headingY, spot.headingX)
        )
        ;(vehicle as HTMLElement).style.opacity =
          `${1 - (isNarrow ? ease(at, 0.2, 0.28) : ease(at, 0.14, 0.24))}`
      }
    }

    return whileSeen(root, ({ at, seconds }) => draw(at, seconds))
  }, [])

  return (
    <footer
      className="lp-end"
      ref={section}
      style={
        { '--long': 1 + CLOSING, '--long-upright': 1 + CLOSING_UPRIGHT } as React.CSSProperties
      }
    >
      <div className="lp-pin">
        <canvas aria-hidden="true" className="lp-canvas" ref={canvas} />
        <div className="lp-lane" ref={lane}>
          {convoy.map((type) => (
            <Vehicle key={type} type={type} />
          ))}
        </div>
        <div className="lp-close">
          <svg aria-label="infinity" fill="currentColor" role="img" viewBox={NAME_BOX}>
            <path d={NAME} />
          </svg>
          <p>All services. All India. One platform.</p>
          <nav aria-label="Sections of this page">
            {links.map(({ href, label }) => (
              <a href={href} key={href}>
                {label}
              </a>
            ))}
          </nav>
          <small>© {new Date().getFullYear()} Infinity</small>
        </div>
      </div>
    </footer>
  )
}

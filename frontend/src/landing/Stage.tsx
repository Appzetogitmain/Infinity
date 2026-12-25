/**
 * The first part of the page. The symbol fills the screen and the services ride along its band. Scrolling
 * uncoils it into a straight road, and the services pass one by one.
 */
import { ArrowDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { services } from './content'
import { follow, scrollInto, whileSeen, type Frame } from './motion'
import { FlatSymbol, Picture } from './Picture'
import { Ribbon, canDraw, keepDrawn, type Sprite } from './ribbon/Ribbon'
import {
  MIDDLE,
  STOPS,
  clamp,
  coilOf,
  ease,
  layoutOf,
  mix,
  newLine,
  placeOn,
  reachOf,
  shapeStage,
  type Coil,
  type Layout,
} from './ribbon/shapes'

/** Screens of scrolling: to open the symbol, and to pass one service. */
const OPENING = 1.05
const PER_SERVICE = 0.24
const SCREENS = 1 + OPENING + PER_SERVICE * (services.length - 0.4)

/** Width and height of each picture inside its square, in the order of the services. */
const boxes = [
  [0.958, 0.548],
  [0.91, 0.658],
  [0.852, 0.704],
  [0.883, 0.679],
  [0.754, 0.796],
  [0.833, 0.721],
  [0.94, 0.64],
  [0.835, 0.719],
  [0.819, 0.733],
  [0.821, 0.729],
  [0.735, 0.815],
  [0.863, 0.696],
] as const
/** The free edge under each picture in its square. */
const EDGE = 0.021
const TAXI = 0

const cycle = (n: number) => ((Math.round(n) % STOPS) + STOPS) % STOPS

/** Seconds that a service stays at the crossing. Most of the time it hardly moves, so its name can be read. */
const STAY = 2.7
const carousel = (seconds: number) => {
  const turns = seconds / STAY
  const whole = Math.floor(turns)
  const part = turns - whole
  return whole + part * 0.1 + ease(part, 0.62, 1) * 0.9
}

function ride(
  l: Layout,
  line: ReturnType<typeof newLine>,
  m: { open: number; active: number; front: number; grown: number; touched: number },
  sprites: Sprite[]
) {
  const { open, active, front, grown, touched } = m
  sprites.length = 0
  const onSymbol = l.band * (l.isTall ? 1.75 : 1.9)
  const onRoad = l.gap * 0.86
  const extra = ease(open, 0.12, 0.5)
  // Before the road is open, `front` turns the ring. On the road, each service has its own stop.
  for (let j = Math.ceil(front - 9); MIDDLE + j - front < 25.5; j++) {
    const stop = MIDDLE + j - front
    if (stop < -3) continue
    const shown = stop >= 0 && stop < STOPS ? 1 : extra
    if (shown <= 0) continue
    const fromFront = stop - MIDDLE - active * open
    const near = Math.exp(-((fromFront / mix(0.42, 0.6, open)) ** 2))
    const at = placeOn(line, stop + Math.tanh(fromFront * 1.5) * 0.42 * open)
    if (at.x < -200 || at.x > l.width + 200 || at.y < -260 || at.y > l.height + 260) continue
    const cell = cycle(j)
    const [w, h] = boxes[cell]!
    // When the page opens, each picture jumps up as soon as the band has reached its place.
    const come =
      grown < 1 ? ease(reachOf(grown) - Math.min(MIDDLE, Math.abs(stop - MIDDLE)), 0.5, 1.9) : 1
    const grow = shown * come * (1 + 0.7 * come * (1 - come)) * (cell === touched ? 1.14 : 1)
    const size = mix(onSymbol * (1 + 0.75 * near), onRoad * (1 + 1.2 * near), open) * grow
    // On the symbol a picture sits in the middle of the band. On the road it stands on it.
    const y = mix(at.y - (0.5 - EDGE - h / 2) * size, at.y - (0.5 - EDGE) * size + 3, open)
    sprites.push({
      cell,
      x: at.x,
      y,
      // In front of both edges of the band, and still behind the upper band at the crossing.
      z:
        at.z +
        mix(l.band * 0.52 + 30 * near, l.roadBand * 0.56, open) +
        Math.sin(open * Math.PI) * l.roadBand * 0.25,
      size,
      facing: cell === TAXI ? clamp(at.headingX * 2.4, -1, 1) : 1,
      opacity: shown,
      shadow: {
        x: at.x + mix(size * 0.03, 0, open),
        y: mix(at.y + size * 0.13, at.y + 3, open),
        width: w * size * mix(1.04, 0.98, open),
        height: mix(h * size * 1.02, size * 0.15, open),
        opacity: mix(0.3, 0.5, open),
      },
    })
  }
  sprites.sort((a, b) => a.z - b.z)
}

/** The service whose picture is under the pointer, or -1. */
function touch(sprites: Sprite[], x: number, y: number) {
  for (let i = sprites.length - 1; i >= 0; i--) {
    const s = sprites[i]!
    const [w, h] = boxes[s.cell]!
    const bottom = s.y + (0.5 - EDGE) * s.size
    if (Math.abs(x - s.x) < (w * s.size) / 2 && y < bottom && y > bottom - h * s.size) return s.cell
  }
  return -1
}

/** Long names are set narrow and short ones wide, so that all of them fill the page. */
const widthOf = (name: string) => clamp(128 - (name.length - 5) * 6, 75, 125)

function State({ ready }: { ready?: boolean }) {
  return <small className={ready ? 'is-ready' : ''}>{ready ? 'In the app' : 'Coming soon'}</small>
}

export function Stage({ still }: { still: boolean }) {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  const names = useRef<HTMLOListElement>(null)
  /** The service at the crossing of the symbol, and the one in the middle of the road. */
  const [front, setFront] = useState(0)
  const [active, setActive] = useState(0)

  useEffect(() => {
    const root = section.current
    const surface = canvas.current
    if (!root || !surface) return
    const ribbon = new Ribbon(surface)
    const line = newLine()
    const sprites: Sprite[] = []
    let l: Layout | undefined
    let coil: Coil | undefined
    let ring = 0
    // The band draws itself once, and the pictures come up behind its ends as soon as they are loaded.
    let grown = still || window.scrollY > window.innerHeight * 0.4 ? 1 : 0
    let come = grown
    let seconds = 0
    const pointer = { x: 0, y: 0, atX: 0, atY: 0, pageX: -999, pageY: -999 }
    let shownFront = 0
    let shownActive = 0

    const measure = () => {
      const width = surface.clientWidth
      const height = surface.clientHeight
      if (!width || !height || (l && l.width === width && l.height === height)) return
      l = layoutOf(width, height, 72, foot.current?.offsetHeight ?? 150)
      coil = coilOf(l)
      ribbon.resize(width, height)
      // The two halves of the headline stand inside the two loops.
      const holes = l.isTall
        ? { ax: -0.085, ay: -0.63, bx: 0.005, by: 0.6 }
        : { ax: -0.637, ay: 0.09, bx: 0.595, by: -0.005 }
      for (const [name, value] of [
        ['--ax', l.x + holes.ax * l.half],
        ['--ay', l.y + holes.ay * l.half],
        ['--bx', l.x + holes.bx * l.half],
        ['--by', l.y + holes.by * l.half],
        ['--half', l.half],
        ['--road', l.roadY],
      ] as const)
        root.style.setProperty(name, `${value.toFixed(1)}px`)
    }

    const draw = ({ at, step }: Pick<Frame, 'at' | 'step'>) => {
      measure()
      if (!l || !coil) return
      const scrolled = still ? 0 : Math.max(0, at)
      if (ribbon.isReady) grown = Math.min(1, grown + step / 1.8)
      if (ribbon.isReady && ribbon.hasPictures) come = Math.min(1, come + step / 1.8)
      const drawn = ease(0.2 + grown * 0.8)
      const open = ease(scrolled, 0.04, OPENING)
      if (!still) seconds += step
      // The ring waits until all pictures are there.
      if (open < 0.5 && !still && come === 1) ring += step
      pointer.atX = follow(pointer.atX, pointer.x, 4, step)
      pointer.atY = follow(pointer.atY, pointer.y, 4, step)

      // While the symbol opens, the ring turns on to the first service.
      const free = carousel(ring)
      const turned = mix(free, Math.round(free / STOPS) * STOPS, ease(open, 0, 0.75))
      const along = Math.max(0, (scrolled - OPENING) / PER_SERVICE)
      const whole = Math.floor(along)
      const service = clamp(whole + ease(along - whole, 0.26, 0.74), 0, services.length - 1)

      shapeStage(line, l, coil, {
        open,
        active: service,
        grown: drawn,
        time: seconds,
        tiltX: pointer.atX,
        tiltY: pointer.atY,
      })
      const touched = touch(sprites, pointer.pageX, pointer.pageY)
      surface.style.cursor = touched < 0 ? '' : 'pointer'
      ride(
        l,
        line,
        { open, active: service, front: turned, grown: ease(0.2 + come * 0.8), touched },
        sprites
      )
      ribbon.draw(
        line,
        seconds,
        {
          x: mix(l.band * 0.12, 0, open),
          y: mix(l.band * 0.3, 34, open),
          soft: mix(l.band * 0.42, 26, open),
          shade: mix(0.2, 0.16, open),
        },
        sprites
      )

      root.style.setProperty('--open', open.toFixed(4))
      root.classList.toggle('is-road', open > 0.72)
      // The names pass like signs along the road, and stretch on their way to the middle.
      if (open > 0.7) {
        for (const [i, item] of [...(names.current?.children ?? [])].entries()) {
          const away = i - service
          const near = 1 - Math.min(1, Math.abs(away) * 2)
          const { style } = item as HTMLElement
          style.opacity = ease(near, 0, 0.6).toFixed(3)
          if (near <= 0) continue
          style.transform = `translateX(${(away * l.width * 0.4).toFixed(1)}px)`
          style.setProperty(
            '--wide',
            `${mix(75, widthOf(services[i]!.name), ease(near)).toFixed(1)}%`
          )
        }
      }
      const nextFront = cycle(free)
      if (nextFront !== shownFront) setFront((shownFront = nextFront))
      const nextActive = Math.round(service)
      if (nextActive !== shownActive) setActive((shownActive = nextActive))
    }

    if (still) return keepDrawn(() => draw({ at: 0, step: 0 }))

    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1
      pointer.pageX = event.clientX
      pointer.pageY = event.clientY
    }
    // A click on a picture goes to its service.
    const click = (event: MouseEvent) => {
      const service = touch(sprites, event.offsetX, event.offsetY)
      if (service >= 0) scrollInto(root, OPENING + PER_SERVICE * service)
    }
    window.addEventListener('pointermove', move, { passive: true })
    surface.addEventListener('click', click)
    const stop = whileSeen(root, draw)
    return () => {
      stop()
      window.removeEventListener('pointermove', move)
      surface.removeEventListener('click', click)
    }
  }, [still])

  return (
    <section
      className={`lp-stage ${still ? 'is-still' : ''} ${canDraw() ? '' : 'is-flat'}`}
      ref={section}
      style={still ? undefined : { height: `${(SCREENS * 100).toFixed(1)}svh` }}
    >
      <div className="lp-pin">
        {canDraw() ? (
          <canvas aria-hidden="true" className="lp-canvas" ref={canvas} />
        ) : (
          <FlatSymbol />
        )}

        <div className="lp-hero">
          <h1>
            <span className="lp-sr">
              One app for rides, food, grocery and everyday services in India
            </span>
            <span aria-hidden="true" className="lp-say is-first">
              <span>One app</span>
              <span>for</span>
            </span>
            {/* The words before stay for a moment, so that they can leave while the new ones arrive. */}
            {(still ? [front] : [cycle(front - 1), front]).map((i) => (
              <span
                aria-hidden="true"
                className={`lp-say is-second ${i === front ? 'is-in' : 'is-out'}`}
                key={i}
              >
                <span>
                  <b>{services[i]!.say[0]}</b>
                </span>
                <span>
                  <b>{services[i]!.say[1]}</b>
                </span>
                <State ready={services[i]!.ready} />
              </span>
            ))}
          </h1>
          <div className="lp-hero-foot" ref={foot}>
            <p>
              Infinity puts everyday and business services in one app, with one account for all of
              them.
            </p>
            <div className="lp-actions">
              <a className="lp-button" href="#services">
                See the services <ArrowDown aria-hidden="true" size={18} />
              </a>
              <a className="lp-button is-quiet" href="#partners">
                Partner with us
              </a>
            </div>
          </div>
        </div>

        <div className="lp-road">
          <header>
            <h2>Twelve services on one line</h2>
            <p>Rides, food and grocery are in the app. The others follow in this first phase.</p>
          </header>
          <ol className="lp-names" ref={names}>
            {services.map((service, i) => (
              <li key={service.name}>
                {still && <Picture at={i} />}
                <h3>{service.name}</h3>
                <p>{service.text}</p>
                <State ready={service.ready} />
              </li>
            ))}
          </ol>
          <div className="lp-dock">
            {services.map((service, i) => (
              <button
                aria-label={`Go to ${service.name}`}
                aria-current={i === active}
                key={service.name}
                onClick={() =>
                  section.current && scrollInto(section.current, OPENING + PER_SERVICE * i)
                }
                type="button"
              >
                <span />
              </button>
            ))}
          </div>
        </div>
      </div>
      <i
        className="lp-anchor"
        id="services"
        style={still ? undefined : { top: `${(OPENING * 100 + 1).toFixed(1)}svh` }}
      />
    </section>
  )
}

/** Four pairs of services, joined by one band that grows from picture to picture while the reader scrolls. */
import { useEffect, useRef } from 'react'
import { connections } from './content'
import { follow, whileSeen, type Frame } from './motion'
import { Picture } from './Picture'
import { Ribbon, type Sprite } from './ribbon/Ribbon'
import { clamp, newLine, shapePath } from './ribbon/shapes'

/** Pixels between two known points of the way. */
const UNIT = 10
const TAXI = 0

type Spot = { x: number; y: number }

/** A line that grows bend by bend, as points that are UNIT apart. */
class Way {
  points: number[] = []
  private at: Spot
  private rest = 0

  constructor(start: Spot) {
    this.at = start
    this.points.push(start.x, start.y)
  }

  get length() {
    return (this.points.length / 2 - 1) * UNIT + this.rest
  }

  bend(a: Spot, b: Spot, end: Spot) {
    const start = this.at
    const steps = 240
    for (let i = 1; i <= steps; i++) {
      const t = i / steps
      const u = 1 - t
      const on = (axis: 'x' | 'y') =>
        u ** 3 * start[axis] +
        3 * u * u * t * a[axis] +
        3 * u * t * t * b[axis] +
        t ** 3 * end[axis]
      const next = { x: on('x'), y: on('y') }
      const long = Math.hypot(next.x - this.at.x, next.y - this.at.y)
      let done = UNIT - this.rest
      for (; done <= long; done += UNIT) {
        this.points.push(
          this.at.x + ((next.x - this.at.x) * done) / long,
          this.at.y + ((next.y - this.at.y) * done) / long
        )
      }
      this.rest = long - (done - UNIT)
      this.at = next
    }
  }
}

export function Connections({ still }: { still: boolean }) {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const root = section.current
    const surface = canvas.current
    if (!root || !surface) return
    const ribbon = new Ribbon(surface)
    const line = newLine()
    const rows = [...root.querySelectorAll<HTMLElement>('.lp-pair')]
    const slots = [...root.querySelectorAll<HTMLElement>('.lp-slot')]
    const grown = slots.map(() => 0)
    let width = 0
    let height = 0
    /** The way of the band through the section, and the places of the pictures on it. */
    let way = new Float32Array()
    let places: (Spot & { size: number; length: number; reader: number })[] = []

    const measure = () => {
      if (root.clientWidth === width && root.clientHeight === height) return
      width = root.clientWidth
      height = root.clientHeight
      const home = root.getBoundingClientRect()
      const spots = slots.map((slot) => {
        const box = slot.getBoundingClientRect()
        return {
          x: box.left - home.left + box.width / 2,
          y: box.top - home.top + box.height / 2,
          size: box.width,
        }
      })
      const isNarrow = width < 760
      const reach = width * (isNarrow ? 0.2 : 0.17)
      // On a small screen the band goes down close to the edge, beside the words.
      const turn = isNarrow ? 1.25 : 0.7
      const track = new Way(spots[0]!)
      places = []
      for (const [i, row] of rows.entries()) {
        const from = spots[i * 2]!
        const to = spots[i * 2 + 1]!
        const next = spots[i * 2 + 2]
        const side = Math.sign(to.x - from.x) * reach
        const sag = isNarrow ? from.size * 0.62 : row.offsetHeight * 0.6
        places.push({ ...from, length: track.length, reader: from.y - from.size * 0.2 })
        // Down under the words and up to the other picture, then round to the next pair without a corner.
        track.bend({ x: from.x + side, y: from.y + sag }, { x: to.x - side, y: to.y + sag }, to)
        places.push({
          ...to,
          length: track.length,
          reader: from.y + (isNarrow ? from.size * 0.7 : row.offsetHeight * 0.36),
        })
        if (next)
          track.bend(
            { x: to.x + side * turn, y: to.y - sag * turn },
            { x: next.x + side * turn, y: next.y - sag * turn },
            next
          )
      }
      way = new Float32Array(track.points)
    }

    /** How long the band is when the reader has come down to `reader`. */
    const lengthAt = (reader: number) => {
      const i = places.findIndex((place) => place.reader > reader)
      if (i === 0) return 0
      const after = places[i]
      const before = places[i - 1]
      if (!after || !before) return places.at(-1)!.length
      return (
        before.length +
        ((reader - before.reader) / (after.reader - before.reader)) * (after.length - before.length)
      )
    }

    const draw = ({ at, top, step, seconds }: Frame) => {
      measure()
      const screen = surface.clientHeight
      ribbon.resize(surface.clientWidth, screen)
      // The end of the band stays a little below the middle of the screen.
      const length = lengthAt((at + 0.7) * window.innerHeight)
      shapePath(line, way, length / UNIT, { up: top, screen, band: clamp(width * 0.036, 21, 62) })

      const sprites: Sprite[] = []
      for (const [i, place] of places.entries()) {
        const g = (grown[i] = follow(grown[i]!, length >= place.length - 30 ? 1 : 0, 7, step))
        const y = place.y + top
        if (g < 0.01 || y < -300 || y > screen + 300) continue
        const { from, to } = connections[Math.floor(i / 2)]!
        const cell = i % 2 ? to : from
        // A little larger than its place for a moment, then back.
        const size = place.size * g * (1 + 0.55 * g * (1 - g))
        sprites.push({
          cell,
          x: place.x,
          y,
          z: 40,
          size,
          facing: cell === TAXI && i % 2 === 0 ? -1 : 1,
          opacity: 1,
          shadow: {
            x: place.x,
            y: y + size * 0.44,
            width: size * 0.92,
            height: size * 0.16,
            opacity: 0.34,
          },
        })
      }
      ribbon.draw(line, seconds, { x: 0, y: 18, soft: 22, shade: 0.17, glint: 0 }, sprites)
      for (const [i, row] of rows.entries()) {
        const start = places[i * 2]!.length
        row.classList.toggle('is-in', length > start + (places[i * 2 + 1]!.length - start) * 0.25)
      }
    }

    return whileSeen(root, draw, 7)
  }, [still])

  return (
    <section className={`lp-pairs ${still ? 'is-still' : ''}`} ref={section}>
      {!still && <canvas aria-hidden="true" ref={canvas} />}
      <header className="lp-wrap" data-reveal>
        <h2>One service leads to the next</h2>
        <p>They share your account and your addresses. This is where Infinity is heading.</p>
      </header>
      {connections.map(({ from, to, title, text }) => (
        <article className="lp-pair" key={title}>
          <span className="lp-slot">{still && <Picture at={from} />}</span>
          <div>
            <h3>{title}</h3>
            <p>{text}</p>
          </div>
          <span className="lp-slot">{still && <Picture at={to} />}</span>
        </article>
      ))}
    </section>
  )
}

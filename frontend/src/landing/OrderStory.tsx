/** One food order on three phones. While the reader scrolls, a delivery partner drives along the road below them. */
import { useEffect, useRef, useState } from 'react'
import { steps } from './content'
import { follow, isUpright, scrollInto, swipeThrough, whileSeen } from './motion'
import { CaptainScreen, CustomerScreen, Phone, VendorScreen } from './phones'
import { Ribbon } from './ribbon/Ribbon'
import { clamp, ease, newLine, shapeRoad } from './ribbon/shapes'
import { Vehicle, drive } from './Vehicle'

/** Screens of scrolling for each step, and on upright screens, where a thumb does it. */
const PER_STEP = 0.66
const PER_STEP_UPRIGHT = 0.42
const screens = (each: number) => 1 + each * (steps.length - 0.6)
/** The phones that matter at each step: 0 the restaurant, 1 the delivery partner, 2 the customer. */
const focus = [[2], [0], [1], [2, 1], [2, 1], [2]]
/**
 * Upright screens show one phone at a time: the place in the row for each step. The row is a ring, so -1 is the
 * customer as well as 2, and every step moves on by one phone.
 */
const turns = [-1, 0, 1, 2, 1, 2]
/** Height of the canvas, and where the road lies in it. */
const STRIP = 240
const ROAD = 110

export function OrderStory() {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const ground = useRef<SVGPathElement>(null)
  const says = useRef<HTMLOListElement>(null)
  const bike = useRef<HTMLDivElement>(null)
  const each = useRef(PER_STEP)
  const [step, setStep] = useState(0)

  useEffect(() => {
    const root = section.current
    const pin = root?.querySelector<HTMLElement>('.lp-pin')
    if (!root || !pin) return
    const ribbon = canvas.current ? new Ribbon(canvas.current) : undefined
    const line = newLine()
    let width = 0
    let height = 0
    let roadY = 0
    let shown = 0
    let isNarrow = false
    let place = turns[0]!
    let isDrawn = false
    const phones = [...root.querySelectorAll<HTMLElement>('.lp-phone')]

    /** Height of the road at x: a flat hill, as in the first part of the page. */
    const road = (x: number) =>
      roadY + height * (isNarrow ? 0.03 : 0.045) * ((x / width) * 2 - 1) ** 2
    const measure = () => {
      if (pin.clientWidth === width && pin.clientHeight === height) return
      width = pin.clientWidth
      height = pin.clientHeight
      isNarrow = isUpright(width, height)
      roadY = height * (isNarrow ? 0.83 : 0.79)
      each.current = isNarrow ? PER_STEP_UPRIGHT : PER_STEP
      isDrawn = false
      if (!isNarrow) for (const { style } of phones) style.transform = style.visibility = ''
      ribbon?.resize(width, STRIP)
      const top = says.current!.offsetTop + says.current!.offsetHeight + (isNarrow ? 26 : 34)
      const scale = clamp(
        Math.min((roadY - top - 26) / 432, (width * (isNarrow ? 0.76 : 0.245)) / 300),
        0.5,
        1.5
      )
      for (const [name, value] of [
        ['--phones', `${top}px`],
        ['--size', scale.toFixed(3)],
        ['--road', `${roadY}px`],
        ['--drop', `${(road(width * 0.2) - roadY).toFixed(1)}px`],
      ] as const) {
        root.style.setProperty(name, value)
      }
      const strip = roadY - ROAD
      root.style.setProperty('--strip', `${strip}px`)
      shapeRoad(line, width, (x) => road(x) - strip, clamp(width * 0.066, 54, 92), 1.13)
      // What lies below the road covers the lower part of the phones.
      const edge = Array.from({ length: 27 }, (_, i) => ((i - 1) / 24) * width).map(
        (x) => `${x.toFixed(1)} ${road(x).toFixed(1)}`
      )
      ground.current?.setAttribute('d', `M${edge.join('L')}V${height + 40}H${-width}Z`)
    }

    /** One phone at a time. It leans with the finger, and past the half it glides on, so it never stops between two. */
    const slide = (p: number, step: number) => {
      const now = clamp(Math.round(p), 0, steps.length - 1)
      const part = clamp(p, 0, steps.length - 1) - now
      const next = turns[now + Math.sign(part)]!
      place = follow(place, turns[now]! + (next - turns[now]!) * Math.abs(part) * 0.24, 9, step)
      for (const [i, { style }] of phones.entries()) {
        const x = ((((i - place + 1.5) % 3) + 3) % 3) - 1.5
        style.transform = `translate3d(${(x * width).toFixed(1)}px, 0, 0)`
        style.visibility = Math.abs(x) > 0.92 ? 'hidden' : ''
      }
    }

    const draw = (at: number, seconds: number, step: number) => {
      measure()
      // The road keeps its shape and only its light moves, slowly: every second frame is enough.
      if (!isDrawn) ribbon?.draw(line, seconds, { x: 0, y: 30, soft: 24, shade: 0.16 })
      isDrawn = !isDrawn
      const p = at / each.current
      if (isNarrow) slide(p, step)
      // It comes for the food, waits at the restaurant, drives to the customer, and leaves when all is done.
      const x =
        width *
        (isNarrow
          ? -0.2 + ease(p, 0.4, 1.7) * 0.42 + ease(p, 1.9, 4) * 0.5 + ease(p, 4.3, 5) * 0.5
          : -0.2 + ease(p, 1.25, 2) * 0.4 + ease(p, 2.45, 3.7) * 0.455 + ease(p, 4.55, 5.2) * 0.8)
      const slope = Math.atan((road(x + 1) - road(x - 1)) / 2)
      if (bike.current) drive(bike.current, 'parcel', x, road(x) + 5, slope)
      const next = clamp(Math.round(p), 0, steps.length - 1)
      if (next !== shown) setStep((shown = next))
    }

    const stop = whileSeen(root, ({ at, seconds, step }) => draw(at, seconds, step))
    const release = swipeThrough(root, {
      count: steps.length,
      first: 0,
      each: () => each.current,
      wide: () => width * (isNarrow ? 0.6 : 0.17),
    })
    return () => {
      stop()
      release()
    }
  }, [])

  const isOn = (phone: number) => focus[step]!.includes(phone)
  return (
    <section
      className="lp-story"
      id="how"
      ref={section}
      style={
        {
          '--long': screens(PER_STEP),
          '--long-upright': screens(PER_STEP_UPRIGHT),
        } as React.CSSProperties
      }
    >
      <div className="lp-pin lp-swipe">
        <h2>One order, three phones</h2>
        <ol className="lp-says" ref={says}>
          {steps.map(({ title, text }, i) => (
            <li className={i === step ? 'is-on' : ''} key={title}>
              <span className="lp-sr">{title}: </span>
              {text}
            </li>
          ))}
        </ol>
        <div aria-hidden="true" className="lp-phones">
          <Phone isDark isOn={isOn(0)} who="The restaurant">
            <VendorScreen step={step} />
          </Phone>
          <Phone isOn={isOn(1)} who="The delivery partner">
            <CaptainScreen step={step} />
          </Phone>
          <Phone isOn={isOn(2)} who="You">
            <CustomerScreen step={step} />
          </Phone>
        </div>
        <svg aria-hidden="true" className="lp-ground">
          <path ref={ground} />
        </svg>
        <canvas aria-hidden="true" className="lp-strip" ref={canvas} style={{ height: STRIP }} />
        <div className="lp-lane">
          <Vehicle ref={bike} type="parcel" />
        </div>
        <div className="lp-verbs">
          {steps.map(({ title }, i) => (
            <button
              aria-current={i === step}
              key={title}
              onClick={() => section.current && scrollInto(section.current, i * each.current)}
              type="button"
            >
              {title}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

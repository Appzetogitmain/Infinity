/** One food order on three phones. While the reader scrolls, a delivery partner drives along the road below them. */
import { useEffect, useRef, useState } from 'react'
import { steps } from './content'
import { isUpright, scrollInto, whileSeen } from './motion'
import { CaptainScreen, CustomerScreen, Phone, VendorScreen } from './phones'
import { Ribbon, canDraw, keepDrawn } from './ribbon/Ribbon'
import { clamp, ease, newLine, shapeRoad } from './ribbon/shapes'
import { Vehicle, drive } from './Vehicle'

/** Screens of scrolling for each step. */
const PER_STEP = 0.66
/** The phones that matter at each step: 0 the restaurant, 1 the delivery partner, 2 the customer. The first one is in the middle on a small screen. */
const focus = [[2], [0], [1], [2, 1], [2, 1], [2]]
/** Height of the canvas, and where the road lies in it. */
const STRIP = 240
const ROAD = 110

export function OrderStory({ still }: { still: boolean }) {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const ground = useRef<SVGPathElement>(null)
  const says = useRef<HTMLOListElement>(null)
  const bike = useRef<HTMLDivElement>(null)
  // Without motion the page shows the most telling moment: the code at the door.
  const [step, setStep] = useState(still ? 4 : 0)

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

    /** Height of the road at x: a flat hill, as in the first part of the page. */
    const road = (x: number) =>
      roadY + height * (isNarrow ? 0.03 : 0.045) * ((x / width) * 2 - 1) ** 2
    const measure = () => {
      if (pin.clientWidth === width && pin.clientHeight === height) return
      width = pin.clientWidth
      height = pin.clientHeight
      isNarrow = isUpright(width, height)
      roadY = height * (isNarrow ? 0.8 : 0.79)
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

    const draw = (at: number, seconds: number) => {
      measure()
      ribbon?.draw(line, seconds, { x: 0, y: 30, soft: 24, shade: 0.16 })
      const p = at / PER_STEP
      // It comes for the food, waits at the restaurant, drives to the customer, and leaves when all is done.
      const [start, shop, home] = isNarrow ? [-0.4, 0.26, 0.26] : [-0.2, 0.2, 0.655]
      const x =
        width *
        (start +
          ease(p, 1.25, 2) * (shop - start) +
          ease(p, 2.45, 3.7) * (home - shop) +
          ease(p, 4.55, 5.2) * 0.8)
      const slope = Math.atan((road(x + 1) - road(x - 1)) / 2)
      if (bike.current) drive(bike.current, 'parcel', x, road(x) + 5, slope)
      const next = clamp(Math.round(p), 0, steps.length - 1)
      if (next !== shown) setStep((shown = next))
    }

    if (still) {
      shown = 4
      return keepDrawn(() => draw(4 * PER_STEP, 0))
    }
    return whileSeen(root, ({ at, seconds }) => draw(at, seconds))
  }, [still])

  const isOn = (phone: number) => focus[step]!.includes(phone)
  return (
    <section
      className={`lp-story ${still ? 'is-still' : ''} ${canDraw() ? '' : 'is-flat'}`}
      id="how"
      ref={section}
      style={still ? undefined : { height: `${(1 + PER_STEP * (steps.length - 0.6)) * 100}svh` }}
    >
      <div className="lp-pin">
        <h2>One order, three phones</h2>
        <ol className="lp-says" ref={says}>
          {steps.map(({ title, text }, i) => (
            <li className={i === step ? 'is-on' : ''} key={title}>
              <span className="lp-sr">{title}: </span>
              {text}
            </li>
          ))}
        </ol>
        <div
          aria-hidden="true"
          className="lp-phones"
          style={{ '--focus': focus[step]![0]! } as React.CSSProperties}
        >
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
        {canDraw() && (
          <canvas aria-hidden="true" className="lp-strip" ref={canvas} style={{ height: STRIP }} />
        )}
        <div className="lp-lane">
          <Vehicle ref={bike} type="parcel" />
        </div>
        {!still && (
          <div className="lp-verbs">
            {steps.map(({ title }, i) => (
              <button
                aria-current={i === step}
                key={title}
                onClick={() => section.current && scrollInto(section.current, i * PER_STEP)}
                type="button"
              >
                {title}
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

import type { Ref } from 'react'
import autoBody from './images/auto-body.webp'
import autoWheel from './images/auto-wheel.webp'
import bikeBody from './images/bike-body.webp'
import bikeWheel from './images/bike-wheel.webp'
import cabBody from './images/cab-body.webp'
import cabWheel from './images/cab-wheel.webp'
import parcelBody from './images/parcel-body.webp'

/**
 * The vehicles of the Captain app in parts, so that the wheels can turn. `wheels` is the middle and radius of
 * each wheel, as in apps/driver-app/src/Vehicles.tsx: shares of the width, and of the height for the second.
 */
const twoWheels: [number, number, number][] = [
  [0.1968, 0.7704, 0.0999],
  [0.8477, 0.776, 0.0999],
]
const vehicles = {
  parcel: { body: parcelBody, wheel: bikeWheel, ratio: 840 / 573, wheels: twoWheels },
  bike: { body: bikeBody, wheel: bikeWheel, ratio: 840 / 573, wheels: twoWheels },
  auto: {
    body: autoBody,
    wheel: autoWheel,
    ratio: 840 / 560,
    wheels: [
      [0.1663, 0.8598, 0.0539],
      [0.9045, 0.8543, 0.0539],
    ],
  },
  cab: {
    body: cabBody,
    wheel: cabWheel,
    ratio: 960 / 405,
    wheels: [
      [0.2098, 0.8035, 0.0572],
      [0.8244, 0.8043, 0.0572],
    ],
  },
} satisfies Record<
  string,
  { body: string; wheel: string; ratio: number; wheels: [number, number, number][] }
>
export type VehicleType = keyof typeof vehicles

export function Vehicle({ type, ref }: { type: VehicleType; ref?: Ref<HTMLDivElement> }) {
  const { body, wheel, ratio, wheels } = vehicles[type]
  return (
    <div aria-hidden="true" className="lp-vehicle" ref={ref} style={{ aspectRatio: ratio }}>
      {wheels.map(([x, y, radius]) => (
        <img
          alt=""
          key={x}
          src={wheel}
          style={{
            left: `${(x - radius) * 100}%`,
            top: `${(y - radius * ratio) * 100}%`,
            width: `${radius * 200}%`,
          }}
        />
      ))}
      <img alt="" src={body} />
    </div>
  )
}

/** The width of each vehicle. Asking the browser for it in every frame would make it work out the page again. */
const widths = new WeakMap<HTMLElement, { screen: number; width: number }>()
function widthOf(element: HTMLElement) {
  const screen = window.innerWidth
  let known = widths.get(element)
  if (!known?.width || known.screen !== screen) {
    known = { screen, width: element.offsetWidth }
    widths.set(element, known)
  }
  return known.width
}

/** Puts a vehicle with its wheels on the ground at x and y, and turns the wheels as far as it has come. */
export function drive(
  element: HTMLElement,
  type: VehicleType,
  x: number,
  y: number,
  slope: number
) {
  const { ratio, wheels } = vehicles[type]
  const width = widthOf(element)
  if (!width) return
  const [, middle, radius] = wheels[0]!
  const ground = (middle / ratio + radius) * width
  element.style.transform = `translate(${(x - width / 2).toFixed(1)}px, ${(y - ground).toFixed(1)}px) rotate(${slope.toFixed(4)}rad)`
  // Straight on the wheels, which have their own layers: nothing is painted again while they turn.
  const turned = `${(x / (radius * width)).toFixed(3)}rad`
  for (const part of element.children) {
    if (part.nextElementSibling) (part as HTMLElement).style.rotate = turned
  }
}

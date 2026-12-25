import pictures from './images/services.webp'
import { LOOP, LOOP_COLOURS } from './ribbon/logo'

/** The picture of a service, cut from the file with all of them. */
export function Picture({ at }: { at: number }) {
  return (
    <i
      aria-hidden="true"
      className="lp-picture"
      style={{
        backgroundImage: `url(${pictures})`,
        backgroundPosition: `${((at % 4) / 3) * 100}% ${(Math.floor(at / 4) / 2) * 100}%`,
      }}
    />
  )
}

/** The symbol without depth, for browsers that cannot draw the band. */
export function FlatSymbol() {
  const parts = LOOP_COLOURS.map((colour, i) => {
    const points = [0, 1, 2, 3, 4, 5].map((n) => {
      const at = ((i * 4 + n) % (LOOP.length / 2)) * 2
      return `${LOOP[at]} ${LOOP[at + 1]}`
    })
    return (
      <path d={`M${points.join('L')}`} fill="none" key={i} stroke={colour} strokeWidth="0.125" />
    )
  })
  return (
    <svg aria-hidden="true" className="lp-flat" viewBox="-1.08 -0.52 2.16 1.04">
      {/* The band that runs over the crossing is drawn after the one below it. */}
      {parts.slice(18)}
      {parts.slice(0, 18)}
    </svg>
  )
}

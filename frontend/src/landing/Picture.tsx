import pictures from './images/services.webp'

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

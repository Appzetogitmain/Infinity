/* The sums behind the graph of the home page. */

/**
 * A scale of `steps` equal steps whose top is at or over `max`, with round numbers on every line.
 * `unit` is the smallest step: 1 for a count, 100 (one rupee) for money in paise.
 */
export function niceScale(max: number, steps = 4, unit = 1) {
  const least = Math.max(max / steps, unit)
  const power = 10 ** Math.floor(Math.log10(least))
  const step = [1, 2, 2.5, 5, 10].map((times) => times * power).find((each) => each >= least && each % unit === 0) ?? 10 * power
  return { step, top: step * steps }
}

/** "₹250", "₹1.5k", "₹2L": short enough to stand beside a graph. */
export function shortRupees(paise: number) {
  const rupees = paise / 100
  const [size, mark] = rupees >= 1e7 ? [1e7, 'Cr'] : rupees >= 1e5 ? [1e5, 'L'] : rupees >= 1e3 ? [1e3, 'k'] : [1, '']
  return `₹${Number((rupees / size).toFixed(1))}${mark}`
}

/** A smooth line through the points. It leaves and reaches each one level, so it never dips under a zero. */
export function linePath(points: readonly { x: number; y: number }[]) {
  return points
    .map(({ x, y }, i) => {
      const before = points[i - 1]
      if (!before) return `M${x},${y}`
      const middle = (before.x + x) / 2
      return `C${middle},${before.y} ${middle},${y} ${x},${y}`
    })
    .join(' ')
}

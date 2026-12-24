/**
 * Where the pin is after part `t` (0 to 1) of its flight, measured from its start. It draws an S: down
 * to the left, up to the right and from there back to the left, where it lands exactly on `to`.
 * `lean` is its tilt in degrees.
 */
export function flight(t: number, to: { x: number; y: number }, width: number) {
  // A Bézier curve. The first bend pulls to the lower left, the second to the right of `to`.
  const first = 3 * (1 - t) ** 2 * t
  const second = 3 * (1 - t) * t ** 2
  return {
    x: 0.85 * width * (second - first) + to.x * t ** 3,
    y: to.y * (second + t ** 3 - 0.45 * first),
    lean: -28 * Math.cos(2 * Math.PI * t) * Math.sin(Math.PI * t),
  }
}

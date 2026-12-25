/**
 * The shapes of the band: the symbol, the straight road, and everything between them.
 *
 * Places on the band are counted in stops. The symbol is 12 stops long, one for each service: stop 6 is the
 * crossing in the middle of the page, and stops 0 and 12 meet under it. The road goes on past both ends.
 * All sizes are CSS pixels from the top left of the canvas. z points at the reader.
 */
import { LOOP, LOOP_COLOURS, LOOP_HEIGHT } from './logo'

/** Points of the band: enough for smooth bends, few enough to work out in every frame. */
export const POINTS = 144
export const STOPS = 12
/** The stop in the middle of the symbol. */
export const MIDDLE = 6
const FIRST = -3
const LAST = 26
const STEP = (LAST - FIRST) / (POINTS - 1)
/** Steps between two points while the strip is laid out. */
const FINE = 4

export type Line = {
  /** x, y, z and lean of each point. Lean 0 faces the reader, a quarter turn lies flat. */
  place: Float32Array
  /** Red, green and blue of each point, and half the width of the band there. */
  look: Float32Array
}
export const newLine = (): Line => ({
  place: new Float32Array(POINTS * 4),
  look: new Float32Array(POINTS * 4),
})

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value))
export const mix = (from: number, to: number, share: number) => from + (to - from) * share
/** 0 before `from`, 1 after `to`, and a soft start and stop between them. */
export const ease = (value: number, from = 0, to = 1) => {
  const t = clamp((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

type Rgb = readonly [number, number, number]
const rgb = (hex: string): Rgb =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as unknown as Rgb
const around = LOOP_COLOURS.map(rgb)
/** The same colours from the left edge of the page to the right one. */
const across = ['#2f03bd', '#4612ea', '#3320ee', '#0c5dfd', '#0299fd'].map(rgb)

const shade = (list: Rgb[], at: number, isRound: boolean, part: 0 | 1 | 2) => {
  const i = Math.floor(at)
  const pick = (n: number) =>
    list[isRound ? ((n % list.length) + list.length) % list.length : clamp(n, 0, list.length - 1)]![
      part
    ]
  return mix(pick(i), pick(i + 1), at - i)
}

/** A smooth curve through four numbers, between the second and the third. */
const curve = (a: number, b: number, c: number, d: number, t: number) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))

/** x or y of the symbol at a stop, from -1 to 1. */
function loopAt(stop: number, part: 0 | 1) {
  const count = LOOP.length / 2
  const at = (stop / STOPS) * count
  const i = Math.floor(at)
  const pick = (n: number) => LOOP[(((n % count) + count) % count) * 2 + part]!
  return curve(pick(i - 1), pick(i), pick(i + 1), pick(i + 2), at - i)
}

export type Layout = {
  width: number
  height: number
  /** On a tall screen the symbol stands upright, like an 8. */
  isTall: boolean
  /** The middle of the symbol, half its length, and the width of its band. */
  x: number
  y: number
  half: number
  band: number
  /** The road: where it is highest, how wide it is, and the space from one stop to the next. */
  roadY: number
  roadBand: number
  gap: number
}

/** Fits the symbol between what stands above and below it. */
export function layoutOf(
  width: number,
  height: number,
  above: number,
  below: number,
  canStand = true
): Layout {
  const isTall = canStand && height > width * 1.05
  const space = height - above - below
  const side = isTall ? 26 : Math.max(24, width * 0.035)
  const long = isTall ? space : width - side * 2
  const short = isTall ? width - side * 2 : space
  // The band and the pictures on it take part of the space themselves, on both sides of the middle line.
  const thin = 0.125
  const [length, rise] = isTall ? [thin * 1.7, thin * 1.1] : [thin, thin * 1.8]
  const half = Math.min(long / (2 + length), short / (2 * LOOP_HEIGHT + rise), 800)
  return {
    width,
    height,
    isTall,
    x: width / 2,
    y: above + space / 2,
    half,
    band: half * thin,
    roadY: height * (isTall ? 0.56 : height < 480 ? 0.45 : 0.5),
    roadBand: clamp(width * 0.075, 58, 104),
    gap: Math.min(clamp(width * (isTall ? 0.42 : 0.142), 112, 236), height * 0.275),
  }
}

/** The symbol at a stop, on the page. */
function symbolAt(l: Layout, stop: number): [x: number, y: number] {
  const x = loopAt(stop, 0)
  const y = loopAt(stop, 1)
  return l.isTall ? [l.x - y * l.half, l.y + x * l.half] : [l.x + x * l.half, l.y + y * l.half]
}

/** Which way each stop of the symbol points, and how far apart the points are. Worked out once for each size. */
export type Coil = {
  angle: Float64Array
  speed: Float64Array
  exactX: Float64Array
  exactY: Float64Array
  offX: Float64Array
  offY: Float64Array
}
const TOTAL = (POINTS - 1) * FINE + 1
const stopOf = (fine: number) => FIRST + (fine * STEP) / FINE
const CENTRE = Math.round(((MIDDLE - FIRST) / STEP) * FINE)

export function coilOf(l: Layout): Coil {
  const angle = new Float64Array(TOTAL)
  const speed = new Float64Array(TOTAL)
  const exactX = new Float64Array(TOTAL)
  const exactY = new Float64Array(TOTAL)
  const tiny = 0.01
  for (let i = 0; i < TOTAL; i++) {
    const [ax, ay] = symbolAt(l, stopOf(i) - tiny)
    const [bx, by] = symbolAt(l, stopOf(i) + tiny)
    ;[exactX[i], exactY[i]] = symbolAt(l, stopOf(i))
    angle[i] = Math.atan2(by - ay, bx - ax)
    speed[i] = Math.hypot(bx - ax, by - ay) / (2 * tiny)
  }
  // Without jumps of a whole turn, starting from the crossing.
  const turn = Math.PI * 2
  for (let i = CENTRE + 1; i < TOTAL; i++)
    angle[i]! -= Math.round((angle[i]! - angle[i - 1]!) / turn) * turn
  for (let i = CENTRE - 1; i >= 0; i--)
    angle[i]! -= Math.round((angle[i]! - angle[i + 1]!) / turn) * turn
  const coil: Coil = {
    angle,
    speed,
    exactX,
    exactY,
    offX: new Float64Array(TOTAL),
    offY: new Float64Array(TOTAL),
  }
  // What laying it out step by step misses, so that the closed symbol is exact.
  walk(coil, l, 0, coil.exactX[CENTRE]!, coil.exactY[CENTRE]!)
  for (let i = 0; i < TOTAL; i++) {
    coil.offX[i] = exactX[i]! - walkX[i]!
    coil.offY[i] = exactY[i]! - walkY[i]!
  }
  return coil
}

const walkX = new Float64Array(TOTAL)
const walkY = new Float64Array(TOTAL)

/** Height of the road at a distance from the middle of the page: it falls away to both sides, like a hill. */
function roadDrop(l: Layout, x: number) {
  const side = (x / (l.width / 2)) ** 2
  return ((Math.min(l.height, l.width * 0.8) * 0.085) / (1 + 0.16 * side)) * side
}

/** Lays the strip out from the crossing to both sides, opened by `open`. */
function walk(coil: Coil, l: Layout, open: number, x: number, y: number) {
  const d = STEP / FINE
  walkX[CENTRE] = x
  walkY[CENTRE] = y
  for (const way of [1, -1]) {
    let px = x
    let py = y
    for (let i = CENTRE; i + way >= 0 && i + way < TOTAL; i += way) {
      const next = i + way
      const from = (stopOf(i) - MIDDLE) * l.gap
      const slope = (roadDrop(l, from + d * l.gap * way) - roadDrop(l, from)) / (d * l.gap * way)
      const flat = Math.atan(slope)
      const middle = (coil.angle[i]! + coil.angle[next]!) / 2
      const heading = mix(middle, flat, open)
      const pace = mix((coil.speed[i]! + coil.speed[next]!) / 2, l.gap * Math.hypot(1, slope), open)
      px += Math.cos(heading) * pace * d * way
      py += Math.sin(heading) * pace * d * way
      walkX[next] = px
      walkY[next] = py
    }
  }
}

export type Moment = {
  /** 0 is the closed symbol, 1 the straight road. */
  open: number
  /** The service in the middle of the road. Parts of a stop are between two services. */
  active: number
  /** How far the band has drawn itself from the crossing around both loops, from 0 to 1. */
  grown: number
  /** Seconds, for the slow breathing. */
  time: number
  /** Where the pointer is, from -1 to 1. */
  tiltX: number
  tiltY: number
}

/** The stops on each side of the crossing that the band has reached by now. */
export const reachOf = (grown: number) => grown * (MIDDLE + 2.4)

/** Works out the band for one moment of the first part of the page. */
export function shapeStage(line: Line, l: Layout, coil: Coil, m: Moment) {
  const { place, look } = line
  const open = m.open
  const reach = reachOf(m.grown)
  const middleX = mix(coil.exactX[CENTRE]!, l.x, open)
  const middleY = mix(coil.exactY[CENTRE]!, l.roadY, open)
  if (open < 1) walk(coil, l, open, middleX, middleY)
  const lean = mix(0, 1.13, ease(open, 0.05, 1))
  const turnY = m.tiltX * 0.16 * (1 - open)
  const turnX = -m.tiltY * 0.14 * (1 - open)
  const extra = ease(open, 0.02, 0.4)

  for (let i = 0; i < POINTS; i++) {
    const stop = FIRST + i * STEP
    const fine = i * FINE
    const away = stop - MIDDLE
    const outside = Math.max(0, Math.abs(away) - MIDDLE)
    let x: number
    let y: number
    if (open < 1) {
      x = walkX[fine]! + coil.offX[fine]! * (1 - open)
      y = walkY[fine]! + coil.offY[fine]! * (1 - open)
    } else {
      const far = (away - m.active) * l.gap
      x = l.x + far
      y = l.roadY + roadDrop(l, far)
    }
    const side = (x - l.x) / (l.width / 2)
    // The upper band passes in front. What is wound up beyond the ends waits behind it.
    const zSymbol =
      l.band * (0.62 * Math.cos((away / MIDDLE) * Math.PI) - 0.5 * outside) +
      Math.sin(m.time * 0.7 + stop * 1.05) * l.band * 0.1
    // On a narrow page a deep road would cut through the pictures next to the middle one.
    const zRoad = 60 - (l.isTall ? 40 : 300) * Math.min(side * side, 4)
    let z = mix(zSymbol, zRoad, open)
    if (open < 1) {
      // The whole symbol turns a little towards the pointer.
      const dx = x - l.x
      const dy = y - l.y
      z += dx * Math.sin(turnY) + dy * Math.sin(turnX)
      x = l.x + dx * Math.cos(turnY)
      y = l.y + dy * Math.cos(turnX)
    }
    place[i * 4] = x
    place[i * 4 + 1] = y
    place[i * 4 + 2] = z
    place[i * 4 + 3] =
      lean +
      Math.sin((away / MIDDLE) * Math.PI) * 0.42 * (1 - open) +
      Math.sin(open * Math.PI) * Math.sin(away * 0.8) * 0.75

    const share = clamp((x / l.width) * (across.length - 1), 0, across.length - 1)
    for (const part of [0, 1, 2] as const) {
      look[i * 4 + part] = mix(
        shade(around, (stop / STOPS) * around.length, true, part),
        shade(across, share, false, part),
        open
      )
    }
    // Beyond its ends the band starts thin, hidden under the crossing, and fills up while it opens.
    const full = mix(1 - ease(outside, 0, 1.4), 1, extra)
    look[i * 4 + 3] =
      (mix(l.band, l.roadBand, open) / 2) *
      full *
      (m.grown < 1 ? Math.sqrt(ease(reach - Math.abs(away), 0, 1.1)) : 1)
  }
}

/** Where a stop is on the band as it is now, and which way the band runs there. */
export function placeOn(line: Line, stop: number) {
  const at = clamp((stop - FIRST) / STEP, 0, POINTS - 1.001)
  const i = Math.floor(at)
  const t = at - i
  const pick = (n: number, part: number) => line.place[clamp(n, 0, POINTS - 1) * 4 + part]!
  const along = (part: number) =>
    curve(pick(i - 1, part), pick(i, part), pick(i + 1, part), pick(i + 2, part), t)
  const dx = pick(i + 1, 0) - pick(i, 0)
  const dy = pick(i + 1, 1) - pick(i, 1)
  const length = Math.hypot(dx, dy) || 1
  return { x: along(0), y: along(1), z: along(2), headingX: dx / length, headingY: dy / length }
}

/** The straight path of the delivery road under the phones, or any other line drawn by a function of x. */
export function shapeRoad(
  line: Line,
  width: number,
  y: (x: number) => number,
  band: number,
  lean: number,
  from = -0.12,
  to = 1.12
) {
  for (let i = 0; i < POINTS; i++) {
    const x = mix(from, to, i / (POINTS - 1)) * width
    line.place.set([x, y(x), 0, lean], i * 4)
    const share = clamp((x / width) * (across.length - 1), 0, across.length - 1)
    line.look.set(
      [
        shade(across, share, false, 0),
        shade(across, share, false, 1),
        shade(across, share, false, 2),
        band / 2,
      ],
      i * 4
    )
  }
}

/** Points in the round end of a band that is still growing. */
const ROUND = 10

/**
 * The part of a long way that can be seen now, up to where the band ends. `way` holds x and y of known points,
 * `end` is counted in them, and `up` moves the whole way by what the reader has scrolled.
 */
export function shapePath(
  line: Line,
  way: Float32Array,
  end: number,
  { up, screen, band }: { up: number; screen: number; band: number }
) {
  const count = way.length / 2
  let first = -1
  let last = 0
  for (let i = 0; i < Math.min(count, end); i++) {
    const y = way[i * 2 + 1]! + up
    if (y < -240 || y > screen + 240) continue
    if (first < 0) first = i
    last = i
  }
  if (first < 0) {
    line.look.fill(0)
    return
  }
  // The very end of the band moves smoothly between two known points.
  const until = last >= Math.floor(end) - 1 ? Math.min(end, count - 1.001) : last
  // A round end, with points of its own close together.
  const round = until === end ? Math.min((band * 0.5) / 10, (until - first) / 2) : 0
  const body = POINTS - 3 - (round ? ROUND : 0)
  for (let i = 0; i < POINTS; i++) {
    // The first and last point only guide the curve, so the band runs from the second to the one before the last.
    const n = clamp(i - 1, 0, POINTS - 3)
    const turn = (clamp((n - body) / ROUND) * Math.PI) / 2
    const at = clamp(
      n <= body ? mix(first, until - round, n / body) : until - round + Math.sin(turn) * round,
      0,
      count - 1.001
    )
    const k = Math.floor(at)
    const part = (axis: 0 | 1) => mix(way[k * 2 + axis]!, way[k * 2 + 2 + axis]!, at - k)
    line.place.set([part(0), part(1) + up, Math.sin(at / 31) * 12, Math.sin(at / 47) * 0.5], i * 4)
    const share = clamp((at / count) * (across.length - 1), 0, across.length - 1)
    line.look.set(
      [
        shade(across, share, false, 0),
        shade(across, share, false, 1),
        shade(across, share, false, 2),
        (band / 2) * Math.cos(turn),
      ],
      i * 4
    )
  }
}

/** One clock for the whole landing page, and small helpers for things that follow the scroll. */

export type Frame = {
  /**
   * How far the top of the section has passed the top of the screen, in screens and without jerks: -1 when the
   * section comes into view, 0 when it fills the screen.
   */
  at: number
  /** Where the top of the section is on the screen now, in pixels. */
  top: number
  /** Seconds since the last frame, and since the page opened. */
  step: number
  seconds: number
}
type Follower = {
  root: HTMLElement
  draw: (frame: Frame) => void
  speed: number
  at?: number
  box?: DOMRect
}

let ruler: HTMLElement | undefined

/**
 * One screen in pixels, the same as 100svh in the style sheet. The height of the window will not do: on phones it
 * grows when the browser hides its address bar, and all places on the page would move.
 */
export function screenful() {
  if (!ruler?.isConnected) {
    ruler = document.createElement('div')
    ruler.style.cssText =
      'position:fixed;top:0;width:0;height:100svh;visibility:hidden;pointer-events:none'
    document.body.append(ruler)
  }
  return ruler.offsetHeight
}

const followers = new Set<Follower>()
let last = 0
let frame = 0

function run(now: number) {
  // After a pause, such as a hidden tab, go on from where it was instead of jumping.
  const step = Math.min((now - last) / 1000, 0.05)
  last = now
  const screen = screenful()
  // Read the place of every section before changing any, so that the browser works out the page only once.
  for (const one of followers) one.box = one.root.getBoundingClientRect()
  for (const one of followers) {
    const { top, bottom, width } = one.box!
    // While its window changes, a page can be 0 wide or high for a moment. Then there is nothing to draw.
    if (bottom < 0 || top > window.innerHeight || !width || !screen) {
      one.at = undefined
      continue
    }
    const goal = -top / screen
    one.at = one.at === undefined ? goal : follow(one.at, goal, one.speed, step)
    one.draw({ at: one.at, top, step, seconds: now / 1000 })
  }
  frame = followers.size > 0 ? requestAnimationFrame(run) : 0
}

/** Calls `draw` before every frame in which something of the section can be seen, until the returned function is called. */
export function whileSeen(root: HTMLElement, draw: (frame: Frame) => void, speed = 9) {
  const one: Follower = { root, draw, speed }
  followers.add(one)
  if (!frame) {
    last = performance.now()
    frame = requestAnimationFrame(run)
  }
  return () => {
    followers.delete(one)
  }
}

/** Moves a value towards its goal, just as fast on a slow and on a quick screen. */
export const follow = (value: number, goal: number, speed: number, step: number) =>
  goal + (value - goal) * Math.exp(-speed * step)

/** A phone held sideways, or another window without much height. The style sheet has the same rule. */
export const isLow = (width: number, height: number) => height < 480 && width > height * 1.2

/** One phone at a time in the order story. The style sheet has the same rule. */
export const isUpright = (width: number, height: number) =>
  height > width * 1.2 || (width < 760 && !isLow(width, height))

/** Scrolls until a section has passed the top of the screen by this many screens. */
export function scrollInto(root: HTMLElement, screens: number) {
  window.scrollTo({
    top: root.getBoundingClientRect().top + window.scrollY + screenful() * screens,
    behavior: 'smooth',
  })
}

type Stops = {
  count: number
  /** Screens of scrolling to the first stop, and from one stop to the next. */
  first: number
  each: () => number
  /** How far a finger moves from one stop to the next, in pixels. */
  wide: () => number
}

/**
 * Lets a finger, a mouse or a touchpad also move sideways through a section that goes from stop to stop. It moves
 * the scroll of the page, so both ways always agree. Up and down stays with the browser: see .lp-swipe.
 */
export function swipeThrough(root: HTMLElement, { count, first, each, wide }: Stops) {
  const leave = new AbortController()
  const { signal } = leave
  let start: { x: number; y: number; stop: number; time: number; id: number } | undefined
  let isMoving = false

  const stopNow = () => (-root.getBoundingClientRect().top / screenful() - first) / each()
  const inside = (stop: number) => Math.min(count - 1, Math.max(0, stop))

  root.addEventListener(
    'pointerdown',
    (event) => {
      const stop = stopNow()
      isMoving = false
      start = undefined
      if (!event.isPrimary || event.button !== 0 || stop < -0.6 || stop > count) return
      start = {
        x: event.clientX,
        y: event.clientY,
        stop: inside(stop),
        time: event.timeStamp,
        id: event.pointerId,
      }
    },
    { signal }
  )
  window.addEventListener(
    'pointermove',
    (event) => {
      if (!start || event.pointerId !== start.id) return
      const x = event.clientX - start.x
      if (!isMoving && (Math.abs(x) < 8 || Math.abs(x) < Math.abs(event.clientY - start.y))) return
      isMoving = true
      const top = root.getBoundingClientRect().top + window.scrollY
      const screens = first + inside(start.stop - x / wide()) * each()
      window.scrollTo({ top: top + screens * screenful(), behavior: 'instant' })
    },
    { signal, passive: true }
  )
  const end = (event: PointerEvent) => {
    if (!start || event.pointerId !== start.id) return
    const { x, stop, time } = start
    start = undefined
    if (!isMoving) return
    const moved = (x - event.clientX) / wide()
    // A short, quick swipe is enough for the next stop. A long one ends at the nearest.
    const isQuick = event.timeStamp - time < 350 && Math.abs(moved) < 0.5
    scrollInto(
      root,
      first + inside(Math.round(stop) + (isQuick ? Math.sign(moved) : Math.round(moved))) * each()
    )
  }
  window.addEventListener('pointerup', end, { signal })
  window.addEventListener('pointercancel', end, { signal })
  // The end of a swipe is not a click on what lies under the finger.
  root.addEventListener(
    'click',
    (event) => {
      if (!isMoving) return
      isMoving = false
      event.preventDefault()
      event.stopPropagation()
    },
    { signal, capture: true }
  )
  root.addEventListener(
    'wheel',
    ({ deltaX, deltaY }) => {
      const stop = stopNow()
      if (Math.abs(deltaX) <= Math.abs(deltaY) || stop < -0.6 || stop > count) return
      window.scrollBy({ top: (deltaX / wide()) * each() * screenful(), behavior: 'instant' })
    },
    { signal, passive: true }
  )
  return () => leave.abort()
}

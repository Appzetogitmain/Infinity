/** One clock for the whole landing page, and small helpers for things that follow the scroll. */
import { useEffect, useState } from 'react'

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

const followers = new Set<Follower>()
let last = 0
let frame = 0

function run(now: number) {
  // After a pause, such as a hidden tab, go on from where it was instead of jumping.
  const step = Math.min((now - last) / 1000, 0.05)
  last = now
  const screen = window.innerHeight
  // Read the place of every section before changing any, so that the browser works out the page only once.
  for (const one of followers) one.box = one.root.getBoundingClientRect()
  for (const one of followers) {
    const { top, bottom, width } = one.box!
    // While its window changes, a page can be 0 wide or high for a moment. Then there is nothing to draw.
    if (bottom < 0 || top > screen || !width || !screen) {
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

/** One phone at a time in the order story. The style sheet has the same rule. */
export const isUpright = (width: number, height: number) => width < 760 || height > width * 1.2

const query = '(prefers-reduced-motion: reduce), (min-height: 1px) and (max-height: 479px)'

/**
 * True when the visitor asked for less motion, and on a phone held sideways, which has no room for scenes that
 * stay on the screen. The page then stands still and shows everything at once.
 */
export function useStill() {
  const [still, setStill] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const media = window.matchMedia(query)
    const change = () => setStill(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  return still
}

/** Scrolls until a section has passed the top of the screen by this many screens. */
export function scrollInto(root: HTMLElement, screens: number) {
  window.scrollTo({
    top: root.getBoundingClientRect().top + window.scrollY + window.innerHeight * screens,
    behavior: 'smooth',
  })
}

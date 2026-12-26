import { useEffect } from 'react'

/** Pixels a second. */
const SPEED = 180
/** The first screen stands this long before the page moves. */
const START_MS = 2500
/** After the visitor scrolls, the page waits this long, so it does not fight the finger or the wheel. */
const REST_MS = 900
/** How long the end of the page stands before it starts over. */
const END_MS = 4000

/**
 * The page scrolls down by itself and starts over at the end. A click or tap stops it, the next one starts it again.
 * A click on a link or a button only stops it. Someone who asked their device for less motion starts it themselves.
 */
export function useAutoScroll() {
  useEffect(() => {
    let isOn = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let isHeld = false // a finger is on the screen
    let restUntil = performance.now() + START_MS
    let endedAt = 0
    let at = window.scrollY // kept here, because a browser rounds small steps away
    let last = performance.now()
    let frame = 0

    const jump = (top: number) => {
      at = top
      window.scrollTo({ behavior: 'instant', top })
    }
    const move = (now: number) => {
      frame = requestAnimationFrame(move)
      const ms = Math.min(now - last, 50)
      last = now
      // Moved by something else, such as the scroll bar: go on from there.
      if (!isOn || isHeld || now < restUntil || Math.abs(window.scrollY - at) > 2) {
        at = window.scrollY
        endedAt = 0
        return
      }
      const end = document.documentElement.scrollHeight - window.innerHeight
      if (at < end - 1) return jump(Math.min(at + (ms * SPEED) / 1000, end))
      endedAt ||= now
      if (now - endedAt > END_MS) {
        jump(0)
        restUntil = now + START_MS
      }
    }

    const rest = () => (restUntil = performance.now() + REST_MS)
    const hold = () => (isHeld = true)
    const release = () => {
      isHeld = false
      rest()
    }
    const click = ({ target }: MouseEvent) => {
      const control = (target as Element).closest('a, button')
      if (control?.hasAttribute('data-sound')) return
      isOn = control ? false : !isOn
      restUntil = 0
    }

    const passive = { passive: true }
    window.addEventListener('wheel', rest, passive)
    window.addEventListener('keydown', rest)
    window.addEventListener('touchstart', hold, passive)
    window.addEventListener('touchend', release)
    window.addEventListener('touchcancel', release)
    window.addEventListener('click', click)
    frame = requestAnimationFrame(move)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('wheel', rest)
      window.removeEventListener('keydown', rest)
      window.removeEventListener('touchstart', hold)
      window.removeEventListener('touchend', release)
      window.removeEventListener('touchcancel', release)
      window.removeEventListener('click', click)
    }
  }, [])
}

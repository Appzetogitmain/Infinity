import { useEffect, useRef, useState } from 'react'
import { z } from 'zod'
import { playingSoundSchema } from '@shared/contracts/sounds'
import { photoUrl } from '../shell/session'

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:5000/api/v1'
const answerSchema = z.object({ data: playingSoundSchema })
/** How soon an open page follows a change in the developer panel. */
const CHECK_MS = 30_000
const touches = ['pointerup', 'keydown', 'touchend'] as const

/** The sound's path, null for silence, or undefined when the server could not be asked. */
async function ask() {
  try {
    const response = await fetch(`${API_BASE}/sounds/landing`, { cache: 'no-store' })
    return answerSchema.parse(await response.json()).data.path
  } catch {
    return undefined
  }
}

/**
 * Plays the sound chosen in the developer panel, in a loop, until the visitor stops it with the button of the page.
 * A browser lets no page make sound before the visitor touches it, so then it starts at the first click, tap or key.
 */
export function useLandingSound() {
  const [hasSound, setHasSound] = useState(false)
  const [isPlaying, setPlaying] = useState(false)
  const player = useRef<HTMLAudioElement>(null)
  const isStopped = useRef(false) // by the visitor

  useEffect(() => {
    const audio = new Audio()
    audio.loop = true
    audio.onplay = () => setPlaying(true)
    audio.onpause = () => setPlaying(false)
    player.current = audio
    let wanted: string | null = null
    let isGone = false
    const start = () => {
      if (wanted && audio.paused && !isStopped.current) audio.play().catch(() => {})
    }
    // The sound button starts and stops by itself.
    const touched = ({ target }: Event) => {
      if (!(target instanceof Element && target.closest('[data-sound]'))) start()
    }
    const check = async () => {
      const path = await ask()
      if (isGone || path === undefined) return
      if (path !== wanted) {
        wanted = path
        setHasSound(path !== null)
        if (path) audio.src = photoUrl(path)
        else audio.pause()
      }
      start()
    }
    for (const touch of touches) window.addEventListener(touch, touched)
    void check()
    const timer = setInterval(() => void check(), CHECK_MS)
    return () => {
      isGone = true
      clearInterval(timer)
      for (const touch of touches) window.removeEventListener(touch, touched)
      audio.pause()
    }
  }, [])

  const toggle = () => {
    const audio = player.current
    if (!audio) return
    isStopped.current = !audio.paused
    if (audio.paused) audio.play().catch(() => {})
    else audio.pause()
  }

  return { hasSound, isPlaying, toggle }
}

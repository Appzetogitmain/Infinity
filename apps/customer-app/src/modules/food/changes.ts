import { useEffect } from 'react'
import { z } from 'zod'
import { api } from '../../api'

const listeners = new Set<() => void>()
let seen = 0
let isAsking = false

/**
 * The server answers this question only when an admin changes something, or after 25 seconds. Then the app asks again.
 * There is one question for the whole app: a phone keeps few connections to a server, and this one stays open.
 */
async function ask() {
  if (isAsking) return
  isAsking = true
  let rest = 1_000
  try {
    const version = await api(`/food/changes?seen=${seen}`, z.number())
    if (seen && version !== seen) listeners.forEach((tell) => tell())
    seen = version
  } catch {
    rest = 5_000 // no internet, or the server is starting again
  }
  isAsking = false
  // A timer stands still while the app is in the background, so the questions stop too.
  if (listeners.size) setTimeout(() => void ask(), rest)
}

/** Calls `onChange` at the moment an admin adds, changes or removes something of Food. */
export function useAdminChanges(isOn: boolean, onChange: () => void) {
  useEffect(() => {
    if (!isOn) return
    listeners.add(onChange)
    void ask()
    return () => void listeners.delete(onChange)
  }, [isOn, onChange])
}

import { createAsyncStorage } from '@react-native-async-storage/async-storage'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { mapKeySchema } from '@shared/contracts/places'
import { api } from './api'
import { isUsable, readSession, sessionRequest, sessionUrl, viewportUrl } from './tiles'
import type { GoogleMap } from './tiles'

/** One session for every map of the app, also after a restart. */
const storage = createAsyncStorage('infinity-driver-map')
/** After a "no", how long before the app asks again. */
const AGAIN = 5 * 60_000
/** So many pictures in a row that do not load mean Google says no. */
const REFUSED = 3

let google: GoogleMap | undefined
let nextCheck = 0
let isChecking = false
let failures = 0
const listeners = new Set<() => void>()

function show(next: GoogleMap | undefined) {
  google = next
  listeners.forEach((listener) => listener())
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

async function savedSession(): Promise<GoogleMap | undefined> {
  try {
    return JSON.parse((await storage.getItem('session')) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

/** Gets the key from our server and a session from Google. Until both are there the map stays as it is. */
async function check() {
  if (isChecking || Date.now() < nextCheck || (google && isUsable(google, google.key, Date.now()))) return
  isChecking = true
  try {
    const { key } = await api('/places/map-key', mapKeySchema)
    if (!key) return show(undefined)
    const saved = await savedSession()
    if (isUsable(saved, key, Date.now())) return show(saved)
    const answer = await fetch(sessionUrl(key), {
      body: JSON.stringify(sessionRequest),
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    })
    const made = answer.ok ? readSession(key, await answer.json()) : undefined
    show(made)
    if (made) storage.setItem('session', JSON.stringify(made)).catch(() => undefined)
  } catch {
    show(undefined)
  } finally {
    nextCheck = Date.now() + AGAIN
    isChecking = false
  }
}

export const tileLoaded = () => {
  failures = 0
}
export const tileFailed = () => {
  if (!google || ++failures < REFUSED) return
  failures = 0
  nextCheck = Date.now() + AGAIN
  storage.removeItem('session').catch(() => undefined)
  show(undefined)
}

/** The Google map to draw, or nothing for OpenStreetMap. */
export function useGoogleMap() {
  useEffect(() => void check(), [])
  return useSyncExternalStore(subscribe, () => google)
}

/** The "Map data" line that Google asks for under its pictures. */
export function useMapData(map: GoogleMap | undefined, area: Parameters<typeof viewportUrl>[1] | undefined) {
  const url = map && area ? viewportUrl(map, area) : undefined
  const [text, setText] = useState('')
  useEffect(() => {
    if (!url) return
    // Waits until the map rests.
    const timer = setTimeout(() => {
      fetch(url)
        .then((answer) => (answer.ok ? answer.json() : undefined))
        .then((found: { copyright?: unknown } | undefined) => typeof found?.copyright === 'string' && setText(found.copyright))
        .catch(() => undefined)
    }, 600)
    return () => clearTimeout(timer)
  }, [url])
  return text || 'Map data'
}

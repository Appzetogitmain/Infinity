import { useSyncExternalStore } from 'react'
import { publicBrandSchema } from '@shared/contracts/business'
import { photoUrl, publicRequest } from './session'

/** The logo an admin saved in Global > Settings > Business Setup, for every panel and the browser tab. */

let logo = ''
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const loads = (src: string) =>
  new Promise<boolean>((done) => {
    const image = new Image()
    image.onload = () => done(true)
    image.onerror = () => done(false)
    image.src = src
  })

/** Reads the saved logo and puts it on the browser tab. Call it again after it is changed. */
export async function loadBrand() {
  const saved = await publicRequest('/brand', publicBrandSchema).then(
    ({ logoUrl }) => photoUrl(logoUrl),
    () => undefined
  )
  // The server could not be asked: what is shown stays.
  if (saved === undefined) return
  // A picture that does not load, such as one uploaded to another server, is not used.
  logo = saved && (await loads(saved)) ? saved : ''
  const icon = document.querySelector('link[rel="icon"]')
  icon?.removeAttribute('type')
  icon?.setAttribute('href', logo || '/favicon.png')
  listeners.forEach((listener) => listener())
}

/** Empty until a logo is saved: each place then shows its own. */
export const useLogo = () => useSyncExternalStore(subscribe, () => logo)

import { useSyncExternalStore } from 'react'
import { publicBrandSchema } from '@shared/contracts/business'
import { photoUrl, publicRequest } from './session'

/** The logos an admin saved in Global > Settings > Business Setup: the admin panel, the partner panel and the browser tab. */

/** The Infinity sign, shown in every place that has no logo of its own. */
export const builtInLogo = '/favicon.png'

let logos = { logoUrl: '', partnerLogoUrl: '', faviconUrl: '' }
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

/** A picture that does not load, such as one uploaded to another server, is not used. */
const usable = async (path: string) => {
  const src = photoUrl(path)
  return src && (await loads(src)) ? src : ''
}

/** Reads the saved logos and puts the favicon on the browser tab. Call it again after they are changed. */
export async function loadBrand() {
  const saved = await publicRequest('/brand', publicBrandSchema).catch(() => undefined)
  // The server could not be asked: what is shown stays.
  if (!saved) return
  const [logoUrl, partnerLogoUrl, faviconUrl] = await Promise.all([saved.logoUrl, saved.partnerLogoUrl, saved.faviconUrl].map(usable))
  logos = { logoUrl: logoUrl!, partnerLogoUrl: partnerLogoUrl!, faviconUrl: faviconUrl! }
  const icon = document.querySelector('link[rel="icon"]')
  icon?.removeAttribute('type')
  icon?.setAttribute('href', logos.faviconUrl || builtInLogo)
  listeners.forEach((listener) => listener())
}

/** Empty until a logo is saved: each place then shows its own. */
export const useLogo = (name: 'logoUrl' | 'partnerLogoUrl' = 'logoUrl') => useSyncExternalStore(subscribe, () => logos[name])

/* Google's map script for the web panels. It can be on a page only once, so every map loads it here. */

const PATIENCE_MS = 10_000

let script: Promise<void> | undefined
let isRefused = false
const onRefused = new Set<() => void>()

/** Google checks the key after the script has loaded, and also later, after a map was drawn. */
export const isGoogleRefused = () => isRefused

export function whenGoogleRefused(tell: () => void) {
  onRefused.add(tell)
  return () => void onRefused.delete(tell)
}

export function loadGoogle(key: string) {
  script ??= new Promise<void>((resolve, reject) => {
    const page = window as unknown as Record<string, () => void>
    page.onGoogleMap = () => resolve()
    // Google calls this when it does not accept the key for this website.
    page.gm_authFailure = () => {
      isRefused = true
      onRefused.forEach((tell) => tell())
    }
    const tag = document.createElement('script')
    tag.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key, callback: 'onGoogleMap', loading: 'async', region: 'IN', v: 'quarterly' })}`
    tag.async = true
    tag.onerror = () => reject(new Error('Google Maps did not load.'))
    setTimeout(() => reject(new Error('Google Maps did not answer.')), PATIENCE_MS)
    document.head.append(tag)
  })
  return script
}

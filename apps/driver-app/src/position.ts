export type Point = { latitude: number; longitude: number }

type Get = (
  found: (position: { coords: Point }) => void,
  failed: (error: { code: number }) => void,
  options: { enableHighAccuracy: boolean; maximumAge: number; timeout: number }
) => void

type Answer = { point: Point } | { problem: 'off' | 'not found' }

const UNAVAILABLE = 2 // the code for "location is switched off". A search that took too long has 3.

/**
 * Where the phone is, from GPS or from the Wi-Fi and mobile network around it. GPS is exact but often
 * finds nothing indoors, so the network's answer is used when GPS needs `patience` milliseconds longer.
 */
export function findPosition(get: Get, patience = 4000): Promise<Answer> {
  const ask = (enableHighAccuracy: boolean, maximumAge: number) =>
    new Promise<Answer>((resolve) =>
      get(
        ({ coords: { latitude, longitude } }) => resolve({ point: { latitude, longitude } }),
        ({ code }) => resolve({ problem: code === UNAVAILABLE ? 'off' : 'not found' }),
        { enableHighAccuracy, maximumAge, timeout: 20_000 }
      )
    )

  const gps = ask(true, 10_000)
  const network = ask(false, 30_000).then((near) => {
    const best = gps.then((exact) => ('point' in exact ? exact : near))
    if ('problem' in near) return best
    return Promise.race([best, new Promise<Answer>((resolve) => setTimeout(() => resolve(near), patience))])
  })
  return Promise.race([network, gps.then((exact) => ('point' in exact ? exact : network))])
}

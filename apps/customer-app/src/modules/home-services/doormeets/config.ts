import { photoUrl } from '../../../api'

/** Where the pages think their server is. Nothing is sent there: `bridge.ts` answers every request. */
export const API_BASE_URL = 'https://infinitysuperapp.com/api'
/** The pages only look whether there is a key. Places come from the Infinity server. */
export const MAPS_API_KEY = 'from-server'
/** The full address of a picture that Infinity keeps. */
export const picture = (path: string) => (path ? `${photoUrl(path)}${redrawn.test(path) ? '?v=3' : ''}` : '')
/** Pictures that were made again under the same name. Phones keep a picture for a year, so these need another address. */
const redrawn = /\/home-services\/(infinity|banners)\//

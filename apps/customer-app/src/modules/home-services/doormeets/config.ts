import { photoUrl } from '../../../api'

/** Where the pages think their server is. Nothing is sent there: `bridge.ts` answers every request. */
export const API_BASE_URL = 'https://infinitysuperapp.com/api'
/** The pages only look whether there is a key. Places come from the Infinity server. */
export const MAPS_API_KEY = 'from-server'
/** The full address of a picture that Infinity keeps. */
export const picture = (path: string) => (path ? photoUrl(path) : '')

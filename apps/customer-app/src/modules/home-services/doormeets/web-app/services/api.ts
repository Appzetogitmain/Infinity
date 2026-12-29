import { request } from '../../bridge'
import { apiCache } from '../utils/apiCache'

type Options = { params?: Record<string, unknown>; data?: unknown }
const withQuery = (url: string, params?: Record<string, unknown>) => {
  const query = Object.entries(params ?? {}).filter(([, value]) => value !== undefined && value !== null)
  if (!query.length) return url
  return `${url}${url.includes('?') ? '&' : '?'}${query.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`).join('&')}`
}

/** What the pages of Doormeets call. The bridge answers from Infinity, in the shape they expect. */
const api = {
  get: (url: string, options?: Options) => request('GET', withQuery(url, options?.params)),
  post: (url: string, body?: unknown) => request('POST', url, body),
  put: (url: string, body?: unknown) => request('PUT', url, body),
  patch: (url: string, body?: unknown) => request('PATCH', url, body),
  delete: (url: string, options?: Options) => request('DELETE', withQuery(url, options?.params), options?.data),
}
/** Logging in and out belongs to Infinity. */
export const handleLogout = () => {}
export { apiCache }
export default api

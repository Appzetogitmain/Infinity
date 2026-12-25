import 'dotenv/config'
import { z } from 'zod'

const list = z.string().transform((value) =>
  value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
)

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  CLIENT_URLS: list.pipe(z.array(z.url()).min(1)),
  /** Number of proxies in front of the API. Rate limiting needs the real number. */
  TRUST_PROXY: z.coerce.number().int().nonnegative().default(0),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  REDIS_URL: z.url({ protocol: /^rediss?$/ }),
  /** Encrypts the keys saved from the developer panel. Without it they cannot be saved. */
  ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-f]{64}$/i, 'ENCRYPTION_KEY must be 64 hex characters')
    .optional(),
  /**
   * Phones that log in to every app with 123456, without an SMS. Left out, a developer's PC uses
   * the numbers in core/auth/sms.ts and the live server has none.
   */
  TEST_PHONES: list.optional(),
  /** Google Maps for places and road distance. A key saved in the developer panel goes before this one. */
  GOOGLE_MAPS_SERVER_API_KEY: z.string().trim().optional(),
  /** The folder for uploaded photos. Without it: the folder `storage` beside the backend. */
  STORAGE_ROOT: z.string().min(1).optional(),
})

const result = schema.safeParse(process.env)
if (!result.success) {
  throw new Error(`Check backend/.env:\n${z.prettifyError(result.error)}`)
}

/** The only place that reads process.env. */
export const env = result.data
export const isProduction = env.NODE_ENV === 'production'

/** backend/.env for the developer panel, read only. Secret values never leave the server. */
export function serverSettings() {
  const settings = [
    ['NODE_ENV', false],
    ['PORT', false],
    ['CLIENT_URLS', false],
    ['TRUST_PROXY', false],
    ['DATABASE_URL', true],
    ['REDIS_URL', true],
    ['DB_TUNNEL', false],
    ['DB_TUNNEL_HOST_KEY', false],
    ['DB_TUNNEL_KEY', true],
    ['ENCRYPTION_KEY', true],
    ['STORAGE_ROOT', false],
    ['TEST_PHONES', false],
  ] as const
  return Object.fromEntries(
    settings.map(([name, isSecret]) => {
      const raw = process.env[name] ?? ''
      const value = isSecret ? '' : raw
      const masked = isSecret && raw ? '•••••••• (hidden)' : ''
      return [name, { value, masked, isSet: raw !== '', isSecret, readOnly: true }]
    })
  )
}

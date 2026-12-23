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
})

const result = schema.safeParse(process.env)
if (!result.success) {
  throw new Error(`Check backend/.env:\n${z.prettifyError(result.error)}`)
}

/** The only place that reads process.env. */
export const env = result.data
export const isProduction = env.NODE_ENV === 'production'

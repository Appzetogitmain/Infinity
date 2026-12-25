import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '../generated/prisma/client'
import { env } from './env'

export const db = new PrismaClient({
  // Connections stay open for 5 minutes: opening one takes a second from a developer's PC, and the default closes them after 10 seconds.
  adapter: new PrismaPg({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 5000, idleTimeoutMillis: 300_000 }),
})

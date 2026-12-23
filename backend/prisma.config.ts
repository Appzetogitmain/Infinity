import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema',
  migrations: { path: 'prisma/migrations' },
  // Empty is fine for `prisma generate`; migrations need a real DATABASE_URL.
  datasource: { url: process.env.DATABASE_URL ?? '' },
})

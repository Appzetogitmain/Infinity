import { z } from 'zod'
import { db } from '../config/database'
import { hashPassword } from '../core/auth/password'

/**
 * Creates a panel account, or resets its password and access.
 * ADMIN_PASSWORD=... npm run admin:create -- <email> [--developer] [--name "Full Name"]
 */
const args = process.argv.slice(2)
const email = z.email().safeParse(args[0]?.toLowerCase())
const password = z.string().min(10).max(200).safeParse(process.env.ADMIN_PASSWORD)
if (!email.success || !password.success) {
  console.error('Give an email address, and set ADMIN_PASSWORD to at least 10 characters.')
  process.exit(1)
}

const nameAt = args.indexOf('--name')
const name = nameAt > 0 ? args[nameAt + 1] : undefined
const access = { isActive: true, isAdmin: true, isDeveloper: args.includes('--developer') }
const passwordHash = await hashPassword(password.data)

const user = await db.adminUser.upsert({
  where: { email: email.data },
  create: { email: email.data, name: name ?? email.data.split('@')[0]!, passwordHash, ...access },
  update: { passwordHash, ...access, ...(name ? { name } : {}) },
})
await db.adminSession.deleteMany({ where: { userId: user.id } })
console.log(`Saved ${user.email} (${access.isDeveloper ? 'admin and developer' : 'admin'})`)
await db.$disconnect()

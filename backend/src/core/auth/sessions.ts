import { createHash, randomBytes } from 'node:crypto'
import type { LoginInput } from '@contracts/admin'
import { db } from '../../config/database'
import { ApiError } from '../../utils/ApiError'
import { recordAudit } from '../audit/audit'
import { hashPassword, verifyPassword } from './password'

export type Panel = 'admin' | 'developer'
const HOURS = 12

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

/** Compared against when the email is unknown, so both failures take the same time. */
const dummyHash = hashPassword(randomBytes(16).toString('hex'))

const canUse = (user: { isActive: boolean; isAdmin: boolean; isDeveloper: boolean }, panel: Panel) =>
  user.isActive && (panel === 'admin' ? user.isAdmin : user.isDeveloper)

export async function login(panel: Panel, { email, password }: LoginInput) {
  const user = await db.adminUser.findUnique({ where: { email } })
  const matches = await verifyPassword(password, user?.passwordHash ?? (await dummyHash))
  // One message for every failure: the page does not reveal which accounts exist.
  if (!user || !matches || !canUse(user, panel)) {
    throw new ApiError(401, 'Email or password is incorrect.', 'INVALID_LOGIN')
  }

  const token = randomBytes(32).toString('base64url')
  await db.adminSession.deleteMany({ where: { userId: user.id, expiresAt: { lt: new Date() } } })
  await db.adminSession.create({
    data: {
      tokenHash: hashToken(token),
      panel,
      userId: user.id,
      expiresAt: new Date(Date.now() + HOURS * 3_600_000),
    },
  })
  await db.adminUser.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
  await recordAudit(user.id, `${panel}.login`, 'admin_user', user.id)
  return { token, user: { id: user.id, name: user.name, email: user.email } }
}

/** The account behind a token, read on every request so removed access ends at once. */
export async function findSessionUser(panel: Panel, token: string) {
  const session = await db.adminSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  })
  if (!session || session.panel !== panel || session.expiresAt < new Date()) return undefined
  if (!canUse(session.user, panel)) return undefined
  const { id, name, email } = session.user
  return { id, name, email }
}

export const logout = (token: string) =>
  db.adminSession.deleteMany({ where: { tokenHash: hashToken(token) } })

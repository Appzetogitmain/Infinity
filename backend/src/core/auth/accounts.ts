import { Router, type RequestHandler, type Response } from 'express'
import { z } from 'zod'
import {
  accountRoles,
  requestOtpSchema,
  updateAccountSchema,
  verifyOtpSchema,
  type AccountDto,
  type AccountRole,
} from '@contracts/accounts'
import { db } from '../../config/database'
import type { Account } from '../../generated/prisma/client'
import { loginLimiter } from '../../middleware/rateLimiter'
import { ApiError } from '../../utils/ApiError'
import { parse } from '../../utils/parse'
import { checkOtp, requestOtp } from './otp'
import { hashToken, newToken, tokenOf } from './tokens'
import { pushDeviceSchema } from '@contracts/push'
import { savePushDevice } from '../notifications/push'

const DAYS = 90
const DAY = 86_400_000

export const toAccountDto = (account: Account): AccountDto => ({
  id: account.id,
  role: account.role as AccountRole,
  phone: account.phone,
  name: account.name,
  email: account.email,
})

async function signIn(role: AccountRole, phone: string, code: string) {
  await checkOtp(`login:${role}`, phone, code)

  // skipDuplicates makes two first logins at the same moment safe: only one account is made.
  const { count } = await db.account.createMany({ data: [{ phone, role }], skipDuplicates: true })
  const account = await db.account.findUniqueOrThrow({ where: { phone_role: { phone, role } } })
  if (!account.isActive) {
    throw new ApiError(403, 'This account is blocked. Please contact support.', 'ACCOUNT_BLOCKED')
  }
  const token = newToken()
  await db.accountSession.deleteMany({ where: { accountId: account.id, expiresAt: { lt: new Date() } } })
  await db.accountSession.create({
    data: { tokenHash: hashToken(token), accountId: account.id, expiresAt: new Date(Date.now() + DAYS * DAY) },
  })
  return { token, account: toAccountDto(account), isNew: count === 1 }
}

/** The account behind a token, read on every request so a blocked account stops at once. */
async function findAccount(token: string) {
  const session = await db.accountSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { account: true },
  })
  return session && session.expiresAt > new Date() && session.account.isActive ? session.account : undefined
}

/** Lets a request through only for a signed-in account with one of these roles. */
export const requireAccount =
  (...roles: AccountRole[]): RequestHandler =>
  async (req, res, next) => {
    const token = tokenOf(req)
    const account = token ? await findAccount(token) : undefined
    if (!account) throw new ApiError(401, 'Please sign in again.', 'UNAUTHENTICATED')
    if (!roles.includes(account.role as AccountRole)) {
      throw new ApiError(403, 'This account cannot do that.', 'WRONG_ROLE')
    }
    res.locals.account = account
    next()
  }

export const accountOf = (res: Response) => res.locals.account as Account

const roleSchema = z.object({ role: z.enum(accountRoles) })

/** /accounts/<role>/otp, /accounts/<role>/login, /accounts/me and /accounts/logout. */
export const accountRoutes = Router()
  .get('/me', requireAccount(...accountRoles), (_req, res) => {
    res.json({ success: true, data: toAccountDto(accountOf(res)) })
  })
  .patch('/me', requireAccount(...accountRoles), async (req, res) => {
    const data = parse(updateAccountSchema, req.body)
    const account = await db.account.update({ where: { id: accountOf(res).id }, data })
    res.json({ success: true, data: toAccountDto(account) })
  })
  .post('/logout', async (req, res) => {
    await db.accountSession.deleteMany({ where: { tokenHash: hashToken(tokenOf(req)) } })
    res.json({ success: true, data: null })
  })
  // The Vendor and Captain apps send their Firebase address, to be rung while they are closed.
  .put('/push-device', requireAccount('partner', 'driver'), async (req, res) => {
    const { token } = parse(pushDeviceSchema, req.body)
    await savePushDevice(hashToken(tokenOf(req)), token)
    res.json({ success: true, data: null })
  })
  .post('/:role/otp', async (req, res) => {
    const { role } = parse(roleSchema, req.params)
    const { phone } = parse(requestOtpSchema, req.body)
    res.json({ success: true, data: await requestOtp(`login:${role}`, phone) })
  })
  .post('/:role/login', loginLimiter, async (req, res) => {
    const { role } = parse(roleSchema, req.params)
    const { phone, code } = parse(verifyOtpSchema, req.body)
    res.json({ success: true, data: await signIn(role, phone, code) })
  })

import { createHash, randomBytes, randomInt } from 'node:crypto'
import { db } from '../../config/database'
import { env, isProduction } from '../../config/env'
import { logger } from '../../config/logger'
import { ApiError } from '../../utils/ApiError'
import { hashPassword, verifyPassword } from './password'

const RESEND_SECONDS = 30
const CODE_MINUTES = 5
const MAX_ATTEMPTS = 5
const MAX_CODES_PER_HOUR = 5
const SESSION_DAYS = 90

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')
const ago = (ms: number) => new Date(Date.now() - ms)
const ahead = (ms: number) => new Date(Date.now() + ms)

const show = ({ id, phone, name }: { id: string; phone: string; name: string | null }) => ({
  id,
  phone,
  name,
})

/** Creates a code for this number. Codes are never part of a response. */
export async function requestOtp(phone: string) {
  // TODO: send the SMS here once a provider is chosen. Until then nobody can log in to production.
  if (isProduction) {
    throw new ApiError(503, 'Login is not available yet. Please try again later.', 'SMS_NOT_READY')
  }

  const code = env.OTP_TEST_CODE ?? String(randomInt(1_000_000)).padStart(6, '0')
  await reserveCode(phone, await hashPassword(code))
  if (!env.OTP_TEST_CODE) logger.info({ phone, code }, 'No SMS on this server. Use this OTP.')
  return { resendAfterSeconds: RESEND_SECONDS, smsSent: false }
}

/** Stores the new code, unless this number asked too soon or too often. */
async function reserveCode(phone: string, codeHash: string) {
  const fresh = {
    codeHash,
    attempts: 0,
    expiresAt: ahead(CODE_MINUTES * 60_000),
    sentAt: new Date(),
  }
  const { count: isNew } = await db.customerOtp.createMany({
    data: { phone, ...fresh, windowStart: new Date() },
    skipDuplicates: true,
  })
  if (isNew) return

  // The conditions are part of the update, so two requests at once cannot both pass.
  const sentAt = { lte: ago(RESEND_SECONDS * 1000) }
  const newHour = await db.customerOtp.updateMany({
    where: { phone, sentAt, windowStart: { lte: ago(3_600_000) } },
    data: { ...fresh, sentCount: 1, windowStart: new Date() },
  })
  if (newHour.count) return
  const sameHour = await db.customerOtp.updateMany({
    where: { phone, sentAt, sentCount: { lt: MAX_CODES_PER_HOUR } },
    data: { ...fresh, sentCount: { increment: 1 } },
  })
  if (sameHour.count) return

  const waiting = await db.customerOtp.count({ where: { phone, sentAt: { gt: sentAt.lte } } })
  throw waiting
    ? new ApiError(429, 'Please wait a few seconds before asking for a new OTP.', 'OTP_TOO_SOON')
    : new ApiError(429, 'Too many OTPs for this number. Try again in an hour.', 'OTP_LIMIT')
}

/** Checks the code and signs the customer in. A new number gets an account. */
export async function verifyOtp(phone: string, code: string) {
  // Counts the attempt first, so parallel guesses cannot go over the limit.
  const { count } = await db.customerOtp.updateMany({
    where: { phone, expiresAt: { gt: new Date() }, attempts: { lt: MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  })
  const otp = count ? await db.customerOtp.findUnique({ where: { phone } }) : null
  if (!otp) throw new ApiError(401, 'This OTP has expired. Please ask for a new one.', 'OTP_EXPIRED')
  if (!(await verifyPassword(code, otp.codeHash))) {
    throw new ApiError(401, 'Wrong OTP. Please try again.', 'WRONG_OTP')
  }
  // Works once. The row stays, because it also counts the codes sent per hour.
  const used = await db.customerOtp.updateMany({
    where: { phone, codeHash: otp.codeHash, expiresAt: { gt: new Date() } },
    data: { expiresAt: new Date() },
  })
  if (!used.count) {
    throw new ApiError(401, 'This OTP has expired. Please ask for a new one.', 'OTP_EXPIRED')
  }

  const customer = await db.customer.upsert({ where: { phone }, create: { phone }, update: {} })
  if (!customer.isActive) {
    throw new ApiError(403, 'This account is blocked. Please contact support.', 'ACCOUNT_BLOCKED')
  }
  const token = randomBytes(32).toString('base64url')
  await db.$transaction([
    db.customerSession.deleteMany({
      where: { customerId: customer.id, expiresAt: { lt: new Date() } },
    }),
    db.customerSession.create({
      data: {
        tokenHash: hashToken(token),
        customerId: customer.id,
        expiresAt: ahead(SESSION_DAYS * 86_400_000),
      },
    }),
    db.customer.update({ where: { id: customer.id }, data: { lastLoginAt: new Date() } }),
  ])
  return { token, customer: show(customer) }
}

/** The customer behind a token, read on every request so blocking someone works at once. */
export async function findCustomer(token: string) {
  const session = await db.customerSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { customer: true },
  })
  if (!session || session.expiresAt < new Date() || !session.customer.isActive) return undefined
  return show(session.customer)
}

export const renameCustomer = async (id: string, name: string) =>
  show(await db.customer.update({ where: { id }, data: { name } }))

export const logoutCustomer = (token: string) =>
  db.customerSession.deleteMany({ where: { tokenHash: hashToken(token) } })

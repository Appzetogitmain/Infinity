import { createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import { OTP_LENGTH } from '@contracts/accounts'
import { db } from '../../config/database'
import { env } from '../../config/env'
import { logger } from '../../config/logger'
import { ApiError } from '../../utils/ApiError'
import { canSkipSms, FIXED_CODE, isDefaultOtpOn, isTestPhone, sendCode, smsGateway, smsUnavailable } from './sms'

const MINUTE = 60_000
const LIFETIME = 5 * MINUTE
const COOLDOWN = 30_000
const MAX_PER_HOUR = 5
const MAX_ATTEMPTS = 5

const sent = { expiresInSeconds: LIFETIME / 1000, resendAfterSeconds: COOLDOWN / 1000 }
const tooMany = (message: string, code: string) => new ApiError(429, message, code)

/** The code is short, so it is stored as a keyed hash. A copy of the database does not reveal it. */
function hashCode(purpose: string, phone: string, code: string) {
  if (!env.ENCRYPTION_KEY) throw new ApiError(503, 'Login is not set up on this server.', 'NO_ENCRYPTION_KEY')
  return createHmac('sha256', env.ENCRYPTION_KEY).update(`otp|${purpose}|${phone}|${code}`).digest('hex')
}

/** Sends a new code. The one before it stops working. */
export async function requestOtp(purpose: string, phone: string) {
  // The team shares the test phones, so the limits do not apply to them. Nothing is stored or sent.
  if (await isTestPhone(phone)) return sent

  const isDefaultOtp = await isDefaultOtpOn()
  const gateway = isDefaultOtp ? undefined : await smsGateway()
  if (!gateway && !isDefaultOtp && !canSkipSms) throw smsUnavailable()
  const code = gateway ? String(randomInt(10 ** OTP_LENGTH)).padStart(OTP_LENGTH, '0') : FIXED_CODE
  const codeHash = hashCode(purpose, phone, code)

  const challenge = await db.$transaction(async (tx) => {
    // One request at a time for a phone, so parallel requests cannot pass the limits together.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`otp|${purpose}|${phone}`}))`
    const now = Date.now()
    const recent = await tx.otpChallenge.findMany({
      where: { purpose, phone, createdAt: { gt: new Date(now - 60 * MINUTE) } },
      orderBy: { createdAt: 'desc' },
    })
    if (recent[0] && now - recent[0].createdAt.getTime() < COOLDOWN) {
      throw tooMany('Please wait a little before asking for another code.', 'OTP_COOLDOWN')
    }
    if (recent.length >= MAX_PER_HOUR) {
      throw tooMany('Too many codes requested. Try again in an hour.', 'OTP_LIMIT')
    }
    await tx.otpChallenge.updateMany({ where: { purpose, phone, consumedAt: null }, data: { consumedAt: new Date(now) } })
    await tx.otpChallenge.deleteMany({ where: { phone, createdAt: { lt: new Date(now - 24 * 60 * MINUTE) } } })
    return tx.otpChallenge.create({
      data: { purpose, phone, codeHash, createdAt: new Date(now), expiresAt: new Date(now + LIFETIME) },
    })
  })

  if (gateway) {
    try {
      await sendCode(gateway, phone, code)
    } catch (error) {
      // Marked as used, not deleted: failed sends still count towards the hourly limit.
      await db.otpChallenge.update({ where: { id: challenge.id }, data: { consumedAt: new Date() } })
      throw error
    }
  } else {
    logger.warn({ phone: `***${phone.slice(-4)}` }, 'No SMS sent: this login uses the fixed code')
  }
  return sent
}

/** Uses up the code, or throws. A code works once. */
export async function checkOtp(purpose: string, phone: string, code: string) {
  const wrong = () => new ApiError(400, 'This code is wrong or has expired.', 'OTP_WRONG')
  if (await isTestPhone(phone)) {
    if (code !== FIXED_CODE) throw wrong()
    return
  }
  const live = { purpose, phone, consumedAt: null, expiresAt: { gt: new Date() } }
  const challenge = await db.otpChallenge.findFirst({ where: live, orderBy: { createdAt: 'desc' } })
  if (!challenge) throw wrong()

  // The try is counted before the code is compared, so parallel guesses cannot pass the limit.
  const counted = await db.otpChallenge.updateMany({
    where: { ...live, id: challenge.id, attempts: { lt: MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  })
  if (!counted.count) throw tooMany('Too many wrong codes. Ask for a new one.', 'OTP_ATTEMPTS')

  const given = Buffer.from(hashCode(purpose, phone, code), 'hex')
  if (!timingSafeEqual(given, Buffer.from(challenge.codeHash, 'hex'))) throw wrong()

  const used = await db.otpChallenge.updateMany({
    where: { id: challenge.id, consumedAt: null },
    data: { consumedAt: new Date() },
  })
  if (!used.count) throw wrong()
}

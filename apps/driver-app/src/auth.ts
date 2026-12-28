import { createAsyncStorage } from '@react-native-async-storage/async-storage'
import { accountSessionSchema, driverSchema, otpSentSchema } from '@shared/contracts/accounts'
import type { DriverDto } from '@shared/contracts/accounts'
import { z } from 'zod'
import { api, setToken } from './api'

/** The login on this phone. What the driver applied with and may do comes from the server. */
export type Session = { phone: string; token: string }
export type Driver = DriverDto

const storage = createAsyncStorage('infinity-driver')

/** The driver who logged in on this phone before, if any. */
export async function loadSession() {
  const saved = await storage.getItem('session')
  if (!saved) return null
  const session = JSON.parse(saved) as Session
  setToken(session.token)
  return session
}

export function saveSession(session: Session) {
  return storage.setItem('session', JSON.stringify(session))
}

/** Whether the captain was already asked on this phone which jobs they take. */
export const wasAskedForJobs = async (accountId: string) => (await storage.getItem(`jobs-${accountId}`)) === 'yes'
export const saveAskedForJobs = (accountId: string) => storage.setItem(`jobs-${accountId}`, 'yes')

/** Logs out here even when the server cannot be reached. */
export async function clearSession() {
  void api('/accounts/logout', z.null(), { method: 'POST' }).catch(() => undefined)
  await storage.clear()
  setToken('')
}

/** 98765 43210. Also groups a number that is still being typed. */
export function showPhone(phone: string) {
  return phone.length > 5 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone
}

/** The code a backend on your own PC accepts. The live server sends a real SMS, unless Default OTP is on. */
export const TEST_CODE = '123456'

/** Gives up after 20 seconds, so the button never spins for good. */
export async function sendOtp(phone: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Could not connect. Check your internet and try again.')), 20_000)
  })
  try {
    return await Promise.race([api('/accounts/driver/otp', otpSentSchema, { body: { phone }, method: 'POST' }), late])
  } finally {
    clearTimeout(timer)
  }
}

/** Throws with the reason when the code is refused. */
export async function checkOtp(phone: string, code: string): Promise<Session> {
  const { token } = await api('/accounts/driver/login', accountSessionSchema, {
    body: { code, phone },
    method: 'POST',
  })
  setToken(token)
  return { phone, token }
}

/** The application of this driver. Null before they have applied. */
export const loadDriver = () => api('/driver', driverSchema.nullable())

export const apply = (application: object) =>
  api('/driver/application', driverSchema, { body: application, method: 'PUT' })

import { accountSessionSchema, otpSentSchema } from '@shared/contracts/accounts'
import { z } from 'zod'
import { api, setToken } from './api'
import { readSaved, storage } from './storage'

export type User = { phone: string; name: string; token: string }

/** The user who logged in on this phone before, if any. */
export async function loadUser() {
  const user = await readSaved<User>('user')
  if (!user?.token) return null
  setToken(user.token)
  return user
}

/** Logs out here even when the server cannot be reached. */
export async function clearUser() {
  void api('/accounts/logout', z.null(), { method: 'POST' }).catch(() => {})
  await storage.clear()
  setToken('')
}

/** Gives up after 20 seconds, so the button never spins for ever. */
export async function sendOtp(phone: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('Could not connect. Check your internet and try again.')), 20_000)
  })
  try {
    return await Promise.race([api('/accounts/partner/otp', otpSentSchema, { method: 'POST', body: { phone } }), tooLong])
  } finally {
    clearTimeout(timer)
  }
}

/** Logs in and remembers it. Throws with the reason when the code is refused. */
export async function checkOtp(phone: string, code: string): Promise<User> {
  const { token, account } = await api('/accounts/partner/login', accountSessionSchema, {
    method: 'POST',
    body: { phone, code },
  })
  setToken(token)
  const user = { phone: account.phone, name: account.name, token }
  await storage.setItem('user', JSON.stringify(user))
  return user
}

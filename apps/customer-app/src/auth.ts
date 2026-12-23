import { createAsyncStorage } from '@react-native-async-storage/async-storage'
import { customerSchema, customerSessionSchema, otpSentSchema } from '@shared/contracts/customer'
import { ApiRequestError } from '@shared/contracts/http'
import { z } from 'zod'
import { api } from './api'

/** A logged-in customer. The token proves it to the server. */
export type User = { phone: string; name: string; token: string }

const storage = createAsyncStorage('infinity')

/** The user who logged in on this phone before, if any. */
export async function loadUser() {
  const saved = await storage.getItem('user')
  const user = saved ? (JSON.parse(saved) as User) : null
  return user?.token ? user : null // versions before real login saved no token
}

export function saveUser(user: User) {
  return storage.setItem('user', JSON.stringify(user))
}

export function clearUser() {
  return storage.removeItem('user')
}

/** Works with typed, pasted and autofilled numbers, such as "+91 98765 43210" or "098765 43210". */
export function toPhone(text: string) {
  return text
    .replace(/\D/g, '')
    .replace(/^(?:91|0)(?=\d{10}$)/, '')
    .slice(0, 10)
}

/** 98765 43210. Also groups a number that is still being typed. */
export function showPhone(phone: string) {
  return phone.length > 5 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone
}

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

export const sendOtp = (phone: string) =>
  api('/customer/auth/otp', otpSentSchema, { method: 'POST', body: { phone } })

export const verifyOtp = (phone: string, code: string) =>
  api('/customer/auth/verify', customerSessionSchema, { method: 'POST', body: { phone, code } })

export const saveName = (token: string, name: string) =>
  api('/customer/me', customerSchema, { method: 'PATCH', body: { name }, headers: bearer(token) })

export const endSession = (token: string) =>
  api('/customer/auth/logout', z.null(), { method: 'POST', headers: bearer(token) })

/** False only when the server refuses the login. Without internet the user stays logged in. */
export const isStillLoggedIn = (token: string) =>
  api('/customer/me', customerSchema, { headers: bearer(token) }).then(
    () => true,
    (e: unknown) => !(e instanceof ApiRequestError && e.status === 401)
  )

/** The server's own message, or a readable one when it could not be reached. */
export const messageOf = (error: unknown) =>
  error instanceof ApiRequestError
    ? error.message
    : 'Could not reach the server. Please try again.'

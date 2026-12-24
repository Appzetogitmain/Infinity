import { z } from 'zod'
import picker from './NativePicker'
import { api } from './api'
import type { Address, Place } from './places'
import { readSaved, storage } from './storage'
import type { ThemeName } from './theme'

export type User = {
  phone: string
  name: string
  token: string // of the login, sent with every request
  // TODO: the backend cannot store these yet (accounts), so logging out loses them.
  photo?: string // file on this phone
  email?: string
  born?: string // such as 2000-12-31
  gender?: 'Male' | 'Female' | 'Other'
  city?: string // where the phone was last found
  place?: Place | Address // picked on the location page, goes before the city
  // TODO: the backend has no addresses yet (backend/src/core/location), so logging out loses them.
  addresses?: Address[]
  language?: string // code as in languages/index.ts, English when not chosen
  theme?: ThemeName // the brand when not chosen
  read?: string[] // ids of the notifications this user has read
}

/** The user who logged in on this phone before, if any. */
export async function loadUser() {
  const user = await readSaved<User>('user')
  if (!user?.token) return null // saved by a test build from before the login was connected
  return user
}

export async function saveUser(user: User) {
  await storage.setItem('user', JSON.stringify(user))
  await picker?.keep(user.photo ?? '')
}

/** Logs out here even when the server cannot be reached. */
export async function clearUser() {
  void api('/accounts/logout', z.null(), { method: 'POST' }).catch(() => {})
  await storage.clear()
  await picker?.keep('')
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

// TEST BRANCH ONLY: never merge this or publish it on Google Play. The code is checked on the
// phone. No account is made and no token goes to the server, so orders cannot be placed.
export const TEST_CODE = '123456'

export async function sendOtp(phone: string) {
  if (phone.length !== 10) throw new Error('Enter a valid mobile number.')
}

export async function checkOtp(phone: string, code: string): Promise<User> {
  if (code !== TEST_CODE) throw new Error('Wrong OTP. Please try again.')
  return { phone, name: '', token: 'test' }
}

export async function saveName(name: string) {
  return name
}

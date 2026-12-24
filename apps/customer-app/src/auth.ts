import { createAsyncStorage } from '@react-native-async-storage/async-storage'
import picker from './NativePicker'
import type { Address, Place } from './places'
import type { ThemeName } from './theme'

export type User = {
  phone: string
  name: string
  // TODO: the backend cannot store these yet (backend/src/core/auth), so logging out loses them.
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

const storage = createAsyncStorage('infinity')

/** The user who logged in on this phone before, if any. */
export async function loadUser() {
  const saved = await storage.getItem('user')
  return saved ? (JSON.parse(saved) as User) : null
}

export async function saveUser(user: User) {
  await storage.setItem('user', JSON.stringify(user))
  await picker?.keep(user.photo ?? '')
}

export async function clearUser() {
  await storage.removeItem('user')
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

// TODO: the backend has no login yet (backend/src/core/auth). Until these two functions call it,
// no SMS is sent and only test builds can log in, with this code. Release builds refuse.
export const TEST_CODE = '123456'

export async function sendOtp(phone: string) {
  if (!__DEV__) throw new Error(`Login is not available yet, so no OTP was sent to ${phone}.`)
}

export async function checkOtp(phone: string, code: string) {
  return __DEV__ && phone.length === 10 && code === TEST_CODE
}

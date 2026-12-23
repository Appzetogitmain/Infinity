import { createAsyncStorage } from '@react-native-async-storage/async-storage'

export type User = { phone: string; name: string }

const storage = createAsyncStorage('infinity')

/** The user who logged in on this phone before, if any. */
export async function loadUser() {
  const saved = await storage.getItem('user')
  return saved ? (JSON.parse(saved) as User) : null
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

// TODO: the backend has no login yet (backend/src/core/auth). Until these two functions call it,
// no SMS is sent and every number logs in with this code, also in release builds.
// TEST BRANCH ONLY: never merge this or publish it on Google Play.
export const TEST_CODE = '123456'

export async function sendOtp(phone: string) {
  if (phone.length !== 10) throw new Error('Enter a valid mobile number.')
}

export async function checkOtp(phone: string, code: string) {
  return phone.length === 10 && code === TEST_CODE
}

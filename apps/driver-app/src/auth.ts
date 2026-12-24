import { createAsyncStorage } from '@react-native-async-storage/async-storage'
import type { Vehicle } from './modules/mobility/vehicles'

/** `draft` has not applied yet, `submitted` waits for our team, `approved` may go online. */
export type Driver = {
  phone: string
  kyc: 'draft' | 'submitted' | 'approved'
  name?: string
  vehicle?: Vehicle
}

const storage = createAsyncStorage('infinity-driver')

/** The driver who logged in on this phone before, if any. */
export async function loadDriver() {
  const saved = await storage.getItem('driver')
  return saved ? (JSON.parse(saved) as Driver) : null
}

export function saveDriver(driver: Driver) {
  return storage.setItem('driver', JSON.stringify(driver))
}

export function clearDriver() {
  return storage.removeItem('driver')
}

/** 98765 43210. Also groups a number that is still being typed. */
export function showPhone(phone: string) {
  return phone.length > 5 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone
}

// TODO: the backend has no partner login yet (backend/src/core/auth). Until these two functions call
// it, no SMS is sent and only test builds can log in, with this code. Release builds refuse.
export const TEST_CODE = '123456'

export async function sendOtp(phone: string) {
  if (!__DEV__) throw new Error(`Login is not available yet, so no OTP was sent to ${phone}.`)
}

export async function checkOtp(phone: string, code: string) {
  return __DEV__ && phone.length === 10 && code === TEST_CODE
}

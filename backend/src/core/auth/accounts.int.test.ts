import { randomInt } from 'node:crypto'
import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'
import { renderTemplate } from './sms'

const phones: string[] = []
const newPhone = () => {
  const phone = `9${String(randomInt(1e9)).padStart(9, '0')}`
  phones.push(phone)
  return phone
}
const post = (path: string, body: object) => request(app).post(`/api/v1/accounts${path}`).send(body)
/** Moves the codes of a phone back in time, past the wait between two codes. */
const passTime = (phone: string) =>
  db.otpChallenge.updateMany({ where: { phone }, data: { createdAt: new Date(Date.now() - 60_000) } })

afterAll(async () => {
  await db.account.deleteMany({ where: { phone: { in: phones } } })
  await db.otpChallenge.deleteMany({ where: { phone: { in: phones } } })
  await db.$disconnect()
  redis.disconnect()
})

describe('phone login', () => {
  it('makes one account however the number is typed, and signs out', async () => {
    const phone = newPhone()
    await post('/customer/otp', { phone: `+91 ${phone.slice(0, 5)} ${phone.slice(5)}` }).expect(200)
    const first = await post('/customer/login', { phone, code: '123456' }).expect(200)
    expect(first.body.data).toMatchObject({ isNew: true, account: { phone, role: 'customer' } })

    const used = await post('/customer/login', { phone, code: '123456' }).expect(400)
    expect(used.body.code).toBe('OTP_WRONG')

    await passTime(phone)
    await post('/customer/otp', { phone: `0${phone}` }).expect(200)
    const second = await post('/customer/login', { phone, code: '123456' }).expect(200)
    expect(second.body.data.isNew).toBe(false)
    expect(second.body.data.account.id).toBe(first.body.data.account.id)

    const auth = { Authorization: `Bearer ${second.body.data.token}` }
    await request(app).get('/api/v1/accounts/me').set(auth).expect(200)
    await request(app).post('/api/v1/accounts/logout').set(auth).expect(200)
    await request(app).get('/api/v1/accounts/me').set(auth).expect(401)
  })

  it('stores no code and stops guessing after five tries', async () => {
    const phone = newPhone()
    await post('/partner/otp', { phone }).expect(200)
    const row = await db.otpChallenge.findFirstOrThrow({ where: { phone } })
    expect(JSON.stringify(row)).not.toContain('123456')

    for (let i = 0; i < 5; i++) await post('/partner/login', { phone, code: '000000' }).expect(400)
    const stopped = await post('/partner/login', { phone, code: '123456' }).expect(429)
    expect(stopped.body.code).toBe('OTP_ATTEMPTS')
  })

  it('limits how often codes are sent, and a code works for its own app only', async () => {
    const phone = newPhone()
    await post('/customer/otp', { phone }).expect(200)
    expect((await post('/customer/otp', { phone }).expect(429)).body.code).toBe('OTP_COOLDOWN')
    await post('/driver/login', { phone, code: '123456' }).expect(400)

    for (let i = 0; i < 4; i++) {
      await passTime(phone)
      await post('/customer/otp', { phone }).expect(200)
    }
    await passTime(phone)
    expect((await post('/customer/otp', { phone }).expect(429)).body.code).toBe('OTP_LIMIT')
    await post('/customer/otp', { phone: '12345' }).expect(422)
    await post('/admin/otp', { phone }).expect(422)
  })

  it('ends the session of a blocked account at once', async () => {
    const phone = newPhone()
    await post('/customer/otp', { phone }).expect(200)
    const { body } = await post('/customer/login', { phone, code: '123456' }).expect(200)
    const me = () => request(app).get('/api/v1/accounts/me').set({ Authorization: `Bearer ${body.data.token}` })
    await me().expect(200)
    await db.account.update({ where: { id: body.data.account.id }, data: { isActive: false } })
    await me().expect(401)
  })
})

it('puts the code into the approved SMS text', () => {
  expect(renderTemplate('Welcome to ##var##. Your OTP is ##var##.', '482913')).toBe(
    'Welcome to Infinity. Your OTP is 482913.'
  )
})

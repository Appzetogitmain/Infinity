import { randomInt } from 'node:crypto'
import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'

const code = '123456' // OTP_TEST_CODE in vitest.config.ts
const phones: string[] = []
const newPhone = () => {
  const phone = `9${String(randomInt(1_000_000_000)).padStart(9, '0')}`
  phones.push(phone)
  return phone
}
const url = '/api/v1/customer'
const send = (phone: string) => request(app).post(`${url}/auth/otp`).send({ phone })
const verify = (phone: string, typed = code) =>
  request(app).post(`${url}/auth/verify`).send({ phone, code: typed })
const signIn = async (phone: string) => {
  await send(phone).expect(200)
  const { body } = await verify(phone).expect(200)
  return { ...body.data, auth: { Authorization: `Bearer ${body.data.token}` } }
}
/** Moves the last OTP into the past instead of waiting. */
const age = (phone: string, minutes: number) =>
  db.customerOtp.update({
    where: { phone },
    data: { sentAt: new Date(Date.now() - minutes * 60_000) },
  })

afterAll(async () => {
  await db.customer.deleteMany({ where: { phone: { in: phones } } })
  await db.customerOtp.deleteMany({ where: { phone: { in: phones } } })
  await db.$disconnect()
  redis.disconnect()
})

describe('customer login', () => {
  it('creates an account, saves the name and remembers it next time', async () => {
    const phone = newPhone()
    const first = await signIn(phone)
    expect(first.customer).toMatchObject({ phone, name: null })

    await request(app).patch(`${url}/me`).set(first.auth).send({ name: ' Asha ' }).expect(200)
    await age(phone, 2)
    const again = await signIn(phone)
    expect(again.customer).toEqual({ id: first.customer.id, phone, name: 'Asha' })
  })

  it('does not return the code, and stores only hashes', async () => {
    const phone = newPhone()
    const sent = await send(phone).expect(200)
    expect(sent.body.data).toEqual({ resendAfterSeconds: 30, smsSent: false })
    const otp = await db.customerOtp.findUniqueOrThrow({ where: { phone } })
    expect(otp.codeHash).not.toContain(code)

    const { body } = await verify(phone).expect(200)
    const sessions = await db.customerSession.findMany({
      where: { customerId: body.data.customer.id },
    })
    expect(sessions).toHaveLength(1)
    expect(sessions[0]!.tokenHash).not.toBe(body.data.token)
  })

  it('accepts a code only once, even for two requests at the same time', async () => {
    const phone = newPhone()
    await send(phone).expect(200)
    const both = await Promise.all([verify(phone), verify(phone)])
    expect(both.map((r) => r.status).sort()).toEqual([200, 401])
    await verify(phone).expect(401)
  })

  it('stops after five wrong codes, also when they arrive together', async () => {
    const phone = newPhone()
    await send(phone).expect(200)
    const wrong = await Promise.all(Array.from({ length: 7 }, () => verify(phone, '000000')))
    const codes = wrong.map((r) => r.body.code)
    expect(codes.filter((c) => c === 'WRONG_OTP')).toHaveLength(5)
    expect((await verify(phone).expect(401)).body.code).toBe('OTP_EXPIRED')
  })

  it('refuses an expired code', async () => {
    const phone = newPhone()
    await send(phone).expect(200)
    await db.customerOtp.update({ where: { phone }, data: { expiresAt: new Date(Date.now() - 1) } })
    expect((await verify(phone).expect(401)).body.code).toBe('OTP_EXPIRED')
  })

  it('limits how often a number gets a code', async () => {
    const phone = newPhone()
    const together = await Promise.all([send(phone), send(phone), send(phone)])
    expect(together.filter((r) => r.status === 200)).toHaveLength(1)
    expect((await send(phone).expect(429)).body.code).toBe('OTP_TOO_SOON')

    for (let i = 0; i < 4; i++) {
      await age(phone, 1)
      await send(phone).expect(200)
    }
    await age(phone, 1)
    expect((await send(phone).expect(429)).body.code).toBe('OTP_LIMIT')

    await db.customerOtp.update({
      where: { phone },
      data: { windowStart: new Date(Date.now() - 61 * 60_000) },
    })
    await send(phone).expect(200)
  })

  it('checks the input', async () => {
    for (const phone of ['5876543210', '98765', '+919876543210', '']) await send(phone).expect(422)
    const { auth } = await signIn(newPhone())
    await request(app).patch(`${url}/me`).set(auth).send({ name: ' a ' }).expect(422)
  })

  it('ends the session on logout, and at once when the account is blocked', async () => {
    const first = await signIn(newPhone())
    await request(app).get(`${url}/me`).set(first.auth).expect(200)
    await request(app).post(`${url}/auth/logout`).set(first.auth).expect(200)
    await request(app).get(`${url}/me`).set(first.auth).expect(401)

    const phone = newPhone()
    const second = await signIn(phone)
    await db.customer.update({ where: { phone }, data: { isActive: false } })
    await request(app).get(`${url}/me`).set(second.auth).expect(401)
    await age(phone, 2)
    await send(phone).expect(200)
    expect((await verify(phone).expect(403)).body.code).toBe('ACCOUNT_BLOCKED')
  })

  it('keeps customer and staff sessions apart', async () => {
    const { auth } = await signIn(newPhone())
    await request(app).get('/api/v1/admin/me').set(auth).expect(401)
    await request(app).get(`${url}/me`).expect(401)
  })
})

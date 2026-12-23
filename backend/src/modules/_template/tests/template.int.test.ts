import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, describe, expect, it } from 'vitest'
import { app } from '@/app'
import { db } from '@/config/database'
import { redis } from '@/config/redis'

const url = '/api/v1/_template/orders'
const place = (body: object, key: string = randomUUID()) =>
  request(app).post(url).set('Idempotency-Key', key).send(body)
const customer = () => ({ customerId: randomUUID(), totalPaise: 49950 })

afterAll(async () => {
  await db.$disconnect()
  redis.disconnect()
})

describe('template module', () => {
  it('reports a healthy API', async () => {
    const response = await request(app).get('/api/v1/health').expect(200)
    expect(response.body.data.services).toEqual({ database: 'up', redis: 'up' })
  })

  it('moves an order through its flow and records each step', async () => {
    const { body } = await place(customer()).expect(201)
    const id = body.data.id
    expect(body.data).toMatchObject({ status: 'placed', totalPaise: 49950 })

    await request(app).post(`${url}/${id}/status`).send({ to: 'accepted' }).expect(200)
    await request(app).post(`${url}/${id}/status`).send({ to: 'completed' }).expect(200)

    const events = await db.orderEvent.findMany({ where: { orderId: id }, orderBy: { createdAt: 'asc' } })
    expect(events.map((e) => e.toStatus)).toEqual(['placed', 'accepted', 'completed'])
  })

  it('rejects an invalid status change and leaves the order unchanged', async () => {
    const { body } = await place(customer()).expect(201)
    const response = await request(app).post(`${url}/${body.data.id}/status`).send({ to: 'completed' }).expect(409)
    expect(response.body.code).toBe('INVALID_TRANSITION')

    const after = await request(app).get(`${url}/${body.data.id}`).expect(200)
    expect(after.body.data.status).toBe('placed')
  })

  it('creates one order when the same request arrives many times', async () => {
    const [order, key] = [customer(), randomUUID()]
    const responses = await Promise.all(Array.from({ length: 5 }, () => place(order, key)))
    expect(responses.map((r) => r.status)).toEqual([201, 201, 201, 201, 201])
    expect(new Set(responses.map((r) => r.body.data.id)).size).toBe(1)
    expect(await db.order.count({ where: { customerId: order.customerId } })).toBe(1)

    const changed = await place({ ...order, totalPaise: 1 }, key).expect(409)
    expect(changed.body.code).toBe('IDEMPOTENCY_MISMATCH')
  })

  it('accepts only one of two simultaneous status changes', async () => {
    const { body } = await place(customer()).expect(201)
    const change = (to: string) => request(app).post(`${url}/${body.data.id}/status`).send({ to })
    const statuses = (await Promise.all([change('accepted'), change('accepted')])).map((r) => r.status)
    expect(statuses.sort()).toEqual([200, 409])
  })

  it('returns field errors, not internal details, for bad input', async () => {
    const response = await place({ customerId: 'x', totalPaise: 1.5 }).expect(422)
    expect(Object.keys(response.body.fieldErrors)).toEqual(['customerId', 'totalPaise'])
    await request(app).post(url).set('Content-Type', 'application/json').send('{bad').expect(400)
    await request(app).get(`${url}/${randomUUID()}`).expect(404)
  })
})

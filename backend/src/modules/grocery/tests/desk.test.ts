import { describe, expect, it } from 'vitest'
import { businessSchema, customerChangeSchema, findCustomersSchema, findOrdersSchema } from '@contracts/grocery/admin-desk'
import { feedbackInputSchema, safetyChangeSchema, safetyInputSchema, subscribeSchema } from '@contracts/grocery/voice'
import { fillMonths, lastMonths, likeText, uniqueAddresses } from '../desk.rules'

describe('months of the dashboard', () => {
  it('gives the last 12, over the end of a year', () => {
    const months = lastMonths(new Date('2026-02-10T12:00:00Z'), 12)
    expect(months).toHaveLength(12)
    expect(months[0]).toBe('2025-03')
    expect(months.at(-1)).toBe('2026-02')
  })

  it('goes by the clock in India', () => {
    // 1 January, 00:30 in India is still 31 December in UTC.
    expect(lastMonths(new Date('2025-12-31T19:00:00Z'), 2)).toEqual(['2025-12', '2026-01'])
  })

  it('fills a month without orders with zeros', () => {
    expect(fillMonths(['2026-01', '2026-02'], [{ month: '2026-02', orders: 3 }], { orders: 0 })).toEqual([
      { month: '2026-01', orders: 0 },
      { month: '2026-02', orders: 3 },
    ])
  })
})

describe('customers', () => {
  it('searches % and _ as letters', () => {
    expect(likeText('50%_a')).toBe('%50\\%\\_a%')
  })

  it('shows an address once', () => {
    const home = { label: 'Home', line: '12 Lake Road', landmark: '', city: 'Pune', pincode: '411001' }
    const again = { ...home, label: '', line: '12 lake road' }
    const office = { ...home, label: 'Office', line: '4 Hill Street', landmark: 'Near the park' }
    expect(uniqueAddresses([home, again, office])).toEqual([
      { label: 'Home', text: '12 Lake Road, Pune, 411001' },
      { label: 'Office', text: '4 Hill Street, Near the park, Pune, 411001' },
    ])
  })

  it('needs something to change, and keeps false', () => {
    expect(customerChangeSchema.safeParse({}).success).toBe(false)
    expect(customerChangeSchema.parse({ isActive: false })).toEqual({ isActive: false })
  })
})

describe('filters', () => {
  it('reads an address without filters', () => {
    expect(findOrdersSchema.parse({})).toEqual({ list: 'all', search: '', page: 1, limit: 20 })
    expect(findCustomersSchema.parse({})).toEqual({ search: '', sort: 'newest', first: 500 })
  })

  it('refuses days the wrong way round, half paise and too many rows', () => {
    expect(findOrdersSchema.safeParse({ from: '2026-12-25', to: '2026-12-24' }).success).toBe(false)
    expect(findOrdersSchema.safeParse({ minPaise: '10.5' }).success).toBe(false)
    expect(findOrdersSchema.safeParse({ limit: '501' }).success).toBe(false)
  })
})

describe('what people send', () => {
  it('keeps one spelling of a mail address', () => {
    expect(subscribeSchema.parse({ email: ' News@Example.COM ' })).toEqual({ email: 'news@example.com' })
    expect(subscribeSchema.safeParse({ email: 'nobody' }).success).toBe(false)
  })

  it('takes 1 to 5 whole stars', () => {
    expect(feedbackInputSchema.safeParse({ rating: 0 }).success).toBe(false)
    expect(feedbackInputSchema.safeParse({ rating: 4.5 }).success).toBe(false)
    expect(feedbackInputSchema.parse({ rating: 5 })).toEqual({ rating: 5, comment: '', category: '' })
  })

  it('never lets the sender of a safety report choose its priority', () => {
    expect(safetyInputSchema.parse({ description: 'Unsafe driving', priority: 'low' })).toEqual({ category: '', description: 'Unsafe driving' })
    expect(safetyChangeSchema.safeParse({}).success).toBe(false)
  })
})

describe('store setup', () => {
  it('needs a name, a mail address and an Indian phone number', () => {
    const good = { companyName: 'Fresh Mart', email: 'help@example.com', phone: '+91 98765 43210' }
    expect(businessSchema.parse(good)).toMatchObject({ phone: '9876543210', region: 'India', pincode: '' })
    expect(businessSchema.safeParse({ ...good, phone: '12345' }).success).toBe(false)
    expect(businessSchema.safeParse({ ...good, pincode: '01' }).success).toBe(false)
  })
})

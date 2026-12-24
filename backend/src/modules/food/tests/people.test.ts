import { describe, expect, it } from 'vitest'
import { listPeopleCustomersSchema, listPeopleReviewsSchema } from '@contracts/food/people'
import { likeText, placesOf, reviewSummary } from '../people'

describe('the review summary', () => {
  it('counts each star level, from five down to one', () => {
    const summary = reviewSummary([{ rating: 5, count: 6 }, { rating: 4, count: 2 }, { rating: 1, count: 2 }])
    expect(summary).toMatchObject({ total: 10, average: 4, happyPercent: 80, unhappy: 2 })
    expect(summary.levels.map((level) => level.count)).toEqual([6, 2, 0, 0, 2])
    expect(summary.levels[0]).toEqual({ stars: 5, count: 6, percent: 60 })
  })

  it('rounds the average to one decimal', () => {
    expect(reviewSummary([{ rating: 5, count: 1 }, { rating: 4, count: 2 }]).average).toBe(4.3)
  })

  it('has no average while there is no review', () => {
    expect(reviewSummary([])).toMatchObject({ total: 0, average: null, happyPercent: 0, unhappy: 0 })
  })
})

describe('the places a customer ordered to', () => {
  const home = { label: 'Home', line: '12 Lake Road', landmark: '', city: 'Indore', pincode: '452001', location: { latitude: 22.7, longitude: 75.8 } }

  it('lists the same address once, however it was typed', () => {
    const places = placesOf([home, { ...home, line: ' 12  LAKE road' }, { ...home, line: '4 Hill Street' }])
    expect(places.map((place) => place.line)).toEqual(['12 Lake Road', '4 Hill Street'])
  })

  it('leaves out one that cannot be read and stops at the limit', () => {
    expect(placesOf([null, { line: 'x' }, home])).toHaveLength(1)
    expect(placesOf([1, 2, 3].map((n) => ({ ...home, line: `House ${n}` })), 2)).toHaveLength(2)
  })
})

describe('the filters', () => {
  it('looks for % and _ as they are typed', () => {
    expect(likeText('50%_a')).toBe('%50\\%\\_a%')
  })

  it('starts at the first page and limits its size', () => {
    expect(listPeopleCustomersSchema.parse({})).toMatchObject({ offset: 0, limit: 50, sort: 'newest' })
    expect(listPeopleCustomersSchema.safeParse({ limit: '501' }).success).toBe(false)
    expect(listPeopleCustomersSchema.safeParse({ joinedOn: '12/01/2026' }).success).toBe(false)
    expect(listPeopleReviewsSchema.parse({ hidden: 'false', rating: '4' })).toMatchObject({ hidden: false, rating: 4 })
    expect(listPeopleReviewsSchema.safeParse({ rating: '6' }).success).toBe(false)
  })
})

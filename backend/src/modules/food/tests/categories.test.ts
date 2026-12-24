import { describe, expect, it } from 'vitest'
import { dietProblem, inCategory, needsApproval } from '../categories'

describe('menu categories', () => {
  it('keeps dishes out of a category for the other diet', () => {
    expect(dietProblem('both', 'veg')).toBeUndefined()
    expect(dietProblem('both', 'non_veg')).toBeUndefined()
    expect(dietProblem('veg', 'veg')).toBeUndefined()
    expect(dietProblem('veg', 'egg')).toMatch('only for vegetarian')
    expect(dietProblem('non_veg', 'egg')).toBeUndefined()
    expect(dietProblem('non_veg', 'veg')).toMatch('only for non-vegetarian')
  })
  it('finds the dishes of sub-categories too', () => {
    expect(inCategory('a')).toEqual({ OR: [{ id: 'a' }, { parentId: 'a' }] })
  })
  it('asks an admin only about a new name or photo of an approved category', () => {
    const live = { name: 'Rice', image: '', approvalStatus: 'approved' }
    expect(needsApproval(live, { name: 'Rice', image: '' })).toBe(false)
    expect(needsApproval(live, { name: 'Biryani', image: '' })).toBe(true)
    expect(needsApproval({ ...live, approvalStatus: 'pending' }, { name: 'Biryani', image: '' })).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { defaultDocumentLists, type DocumentLists } from '@contracts/partners'
import { changesOnlyOwnLists, reachOf, servicesOf } from './staff.reach'

const id = '019b0000-0000-7000-8000-000000000001'
const food = (method: string, path: string, query: Record<string, unknown> = {}) => reachOf(['food'], { method, path, query })
const get = (path: string, query?: Record<string, unknown>) => food('GET', path, query)

describe('what a module admin may reach', () => {
  it('is their own module', () => {
    expect(get('/food/admin/orders')).toBe('open')
    expect(food('PUT', '/food/admin/settings')).toBe('open')
    expect(reachOf(['grocery'], { method: 'DELETE', path: '/grocery/admin/banners/1', query: {} })).toBe('open')
  })

  it('is no other module', () => {
    expect(get('/grocery/admin/orders')).toBe('closed')
    expect(get('/mobility/admin/rides')).toBe('closed')
    expect(get('/food-court/admin/orders')).toBe('closed')
  })

  it('is nothing of Global', () => {
    for (const path of [
      '/admin/customers', '/admin/drivers', '/admin/wallets', '/admin/wallets/' + id, '/admin/captain-wallets', '/admin/captain-pay',
      '/admin/withdrawals', '/admin/payment-modes', '/admin/modules', '/admin/overview', '/admin/reports/overall',
      '/admin/categories', '/admin/staff/admins', '/admin/staff/roles', '/admin/something-new',
    ]) {
      expect(get(path), path).toBe('closed')
    }
    expect(food('POST', `/admin/drivers/${id}/decision`)).toBe('closed')
    expect(food('POST', `/admin/wallets/${id}/adjustments`)).toBe('closed')
    expect(food('PUT', '/admin/business-setup')).toBe('closed')
    expect(food('POST', '/admin/staff/admins')).toBe('closed')
  })

  it('leaves out the Global pages that Food keeps', () => {
    expect(get('/food/admin/notifications')).toBe('closed')
    expect(food('POST', '/food/admin/notifications')).toBe('closed')
    expect(food('DELETE', `/food/admin/notifications/${id}`)).toBe('closed')
    expect(get('/food/admin/live/drivers')).toBe('closed')
    expect(get('/food/admin/content/about-us')).toBe('open')
    expect(food('PUT', '/food/admin/content/about-us')).toBe('closed')
  })

  it('cannot be passed with capitals or a slash at the end', () => {
    expect(food('POST', '/Food/Admin/Notifications/')).toBe('closed')
    expect(get('/ADMIN/CUSTOMERS/')).toBe('closed')
  })

  it('has the papers of restaurants but not those of delivery partners', () => {
    expect(get('/food/admin/documents', { ownerKind: 'restaurant' })).toBe('open')
    expect(get('/food/admin/documents', { ownerKind: 'driver' })).toBe('closed')
    expect(get('/food/admin/documents')).toBe('closed')
    expect(get('/food/admin/documents', { ownerKind: ['restaurant', 'driver'] })).toBe('closed')
    expect(food('POST', `/food/admin/documents/${id}/decision`)).toEqual({ check: 'food-paper', id })
  })

  it('lists only the partners and tickets of their module', () => {
    expect(get('/admin/partners/applications', { service: 'restaurant' })).toBe('open')
    expect(get('/admin/partners/applications', { service: 'seller' })).toBe('closed')
    expect(get('/admin/partners/applications')).toBe('closed')
    expect(get('/admin/support/tickets', { module: 'food' })).toBe('open')
    expect(get('/admin/support/summary', { module: 'food', kind: 'order_help' })).toBe('open')
    expect(get('/admin/support/tickets', { module: 'grocery' })).toBe('closed')
    expect(get('/admin/support/tickets', { module: '' })).toBe('closed')
    expect(get('/admin/support/tickets')).toBe('closed')
  })

  it('has one application, paper or ticket looked up first', () => {
    expect(get(`/admin/partners/applications/${id}`)).toEqual({ check: 'application', id })
    expect(food('POST', `/admin/partners/applications/${id}/decision`)).toEqual({ check: 'application', id })
    expect(get(`/admin/partners/documents/${id}/file`)).toEqual({ check: 'partner-paper', id })
    expect(food('PUT', `/admin/support/tickets/${id}`)).toEqual({ check: 'ticket', id })
    expect(food('POST', `/admin/support/tickets/${id}/messages`)).toEqual({ check: 'ticket', id })
    expect(get('/admin/partners/applications/not-an-id')).toBe('closed')
  })

  it('has no partners without a service that signs up', () => {
    expect(reachOf(['mobility'], { method: 'GET', path: '/admin/partners/document-lists', query: {} })).toBe('closed')
  })

  it('includes what every module page needs', () => {
    expect(get('/admin/me')).toBe('open')
    expect(get('/admin/staff/me/access')).toBe('open')
    expect(food('POST', '/files')).toBe('open')
    expect(get('/admin/business-setup')).toBe('open')
  })

  it('is only the question who they are, when the role opens nothing', () => {
    expect(reachOf([], { method: 'GET', path: '/admin/me', query: {} })).toBe('open')
    expect(reachOf([], { method: 'POST', path: '/files', query: {} })).toBe('closed')
    expect(reachOf([], { method: 'GET', path: '/food/admin/orders', query: {} })).toBe('closed')
  })
})

describe('the documents partners are asked for', () => {
  const current = defaultDocumentLists
  const changed = (scope: keyof DocumentLists): DocumentLists => ({ ...current, [scope]: [] })

  it('knows the service of each module', () => {
    expect(servicesOf(['food', 'grocery', 'beauty', 'mobility'])).toEqual(['restaurant', 'seller', 'beauty'])
  })

  it('may be changed for the own module only', () => {
    expect(changesOnlyOwnLists(current, current, ['food'])).toBe(true)
    expect(current.restaurant.length).toBeGreaterThan(0)
    expect(changesOnlyOwnLists(current, changed('restaurant'), ['food'])).toBe(true)
    expect(current.all.length).toBeGreaterThan(0)
    expect(changesOnlyOwnLists(current, changed('all'), ['food'])).toBe(false)
    expect(changesOnlyOwnLists(current, changed('restaurant'), ['grocery'])).toBe(false)
  })
})

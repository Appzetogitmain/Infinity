import { describe, expect, it } from 'vitest'
import { businessSetupSchema, logosToShow } from '@contracts/business'

const file = (name: string) => `/files/public/platform/brand/${name}.png`

describe('the logos anyone may read', () => {
  it('uses the brand logo for every place without its own', () => {
    const saved = businessSetupSchema.parse({ logoUrl: file('brand'), captainLogoUrl: file('captain'), email: 'owner@example.com' })
    expect(logosToShow(saved)).toEqual({
      logoUrl: file('brand'),
      userLogoUrl: file('brand'),
      partnerLogoUrl: file('brand'),
      captainLogoUrl: file('captain'),
      faviconUrl: file('brand'),
    })
  })

  it('shows nothing of the company, and nothing before a logo is saved', () => {
    const shown = logosToShow(businessSetupSchema.parse({ companyName: 'Acme' }))
    expect(Object.values(shown)).toEqual(['', '', '', '', ''])
  })
})

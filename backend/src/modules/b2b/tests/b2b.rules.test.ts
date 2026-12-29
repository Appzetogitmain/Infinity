import { describe, expect, it } from 'vitest'
import { b2bBuyerInputSchema, b2bProductInputSchema, b2bSettingsSchema, unitPriceOf } from '@contracts/b2b'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { b2bFlow, quotedFlow } from '../b2b.flow'
import * as rules from '../b2b.rules'

const rice = {
  id: '018f0000-0000-7000-8000-000000000001', name: 'Rice', images: [], hsn: '1006', unit: 'kg', pricePaise: 5000, gstPercent: 5,
  tiers: [{ minQuantity: 500, pricePaise: 4800 }, { minQuantity: 1000, pricePaise: 4500 }],
}

describe('prices', () => {
  it('uses the slab of the quantity', () => {
    expect([100, 499, 500, 999, 1000, 9000].map((count) => unitPriceOf(rice, count))).toEqual([5000, 5000, 4800, 4800, 4500, 4500])
  })
  it('adds GST to each line and to the freight', () => {
    const bill = rules.billOf([rules.lineOf(rice, 100)], 10_000)
    expect(bill).toMatchObject({ goodsPaise: 500_000, gstPaise: 25_500, freightPaise: 10_000, totalPaise: 535_500 })
  })
  it('gives a quotation the same total as the order it becomes', () => {
    const quote = { pricePaise: 3333, gstPercent: 18, freightPaise: 777 }
    const amountPaise = quote.pricePaise * 7
    const line = { ...rules.lineOf(rice, 7), pricePaise: quote.pricePaise, gstPercent: 18, amountPaise, gstPaise: rules.gstOf(amountPaise, 18) }
    expect(rules.quoteTotal(quote, 7)).toBe(rules.billOf([line], quote.freightPaise).totalPaise)
  })
  it('takes commission of the goods only', () => expect(rules.commissionOf(500_000, 5)).toBe(25_000))
})

describe('quantity', () => {
  const stock = { name: 'Rice', moq: 100, stock: 300, unit: 'kg' }
  it('keeps to the minimum and the stock', () => {
    expect(rules.quantityProblem(stock, 100)).toBe('')
    expect(rules.quantityProblem(stock, 99)).toContain('at least 100')
    expect(rules.quantityProblem(stock, 301)).toContain('Only 300')
    expect(rules.quantityProblem({ ...stock, stock: 50 }, 100)).toContain('out of stock')
  })
})

describe('orders', () => {
  it('has a flow without unknown states', () => {
    expect(() => defineOrderFlow(b2bFlow)).not.toThrow()
    expect(defineOrderFlow(quotedFlow).initial).toBe('accepted')
  })
  it('shows a paid order as paid', () => {
    expect(rules.shownState('accepted', null)).toBe('accepted')
    expect(rules.shownState('accepted', new Date())).toBe('paid')
    expect(rules.shownState('dispatched', new Date())).toBe('dispatched')
  })
  it('lets nobody but an admin cancel after the payment or dispatch', () => {
    expect(rules.buyerMayCancel('paid')).toBe(false)
    expect(rules.supplierMayCancel('paid')).toBe(true)
    expect(rules.supplierMayCancel('dispatched')).toBe(false)
    expect(rules.adminNext('dispatched')).toEqual(['delivered', 'cancelled'])
    expect(rules.adminNext('delivered')).toEqual([])
  })
})

describe('days and numbers', () => {
  it('starts the financial year on 1 April in India', () => {
    expect(rules.financialYear(new Date('2027-03-31T18:29:59Z'))).toBe('26-27')
    expect(rules.financialYear(new Date('2027-03-31T18:30:00Z'))).toBe('27-28')
    expect(rules.financialYear(new Date('2099-06-01T00:00:00Z'))).toBe('99-00')
  })
  it('keeps invoice numbers within 16 letters', () => expect(rules.invoiceNumber('26-27', 1)).toBe('26-27/00001'))
  it('ends a day at midnight in India', () => {
    expect(rules.endOfDay('2027-01-31').toISOString()).toBe('2027-01-31T18:29:59.999Z')
    expect(rules.dayInIndia(new Date('2027-01-31T18:30:00Z'))).toBe('2027-02-01')
  })
})

describe('what is typed', () => {
  const product = { ...rice, categoryId: rice.id, moq: 100, stock: 10 }
  it('refuses price slabs that do not get cheaper with more', () => {
    expect(b2bProductInputSchema.safeParse(product).success).toBe(true)
    expect(b2bProductInputSchema.safeParse({ ...product, tiers: [{ minQuantity: 100, pricePaise: 4000 }] }).success).toBe(false)
    expect(b2bProductInputSchema.safeParse({ ...product, tiers: [{ minQuantity: 200, pricePaise: 5000 }] }).success).toBe(false)
  })
  it('needs a GST number of the same state', () => {
    const buyer = { companyName: 'Test Foods', businessType: 'Retailer', contactName: 'Test Person', address: { line: '1 Test Road', city: 'Indore', stateCode: '23', pincode: '452001' } }
    expect(b2bBuyerInputSchema.safeParse({ ...buyer, gstin: '23aaaaa0000a1z5' }).success).toBe(true)
    expect(b2bBuyerInputSchema.safeParse({ ...buyer, gstin: '27AAAAA0000A1Z5' }).success).toBe(false)
    expect(b2bBuyerInputSchema.safeParse({ ...buyer, gstin: '123' }).success).toBe(false)
  })
  it('has words for the home page in settings saved before they existed', () => {
    const old = { ...b2bSettingsSchema.parse({}), texts: undefined }
    expect(b2bSettingsSchema.parse(old).texts).toMatchObject({ title: 'B2B Procurement', rfqButton: 'Request quotations' })
  })
  it('lets an admin hide a label but not empty the title', () => {
    expect(b2bSettingsSchema.safeParse({ texts: { trust: ['', '', ''], subtitle: '' } }).success).toBe(true)
    expect(b2bSettingsSchema.safeParse({ texts: { title: ' ' } }).success).toBe(false)
  })
  it('has settings before an admin saves any', () => expect(b2bSettingsSchema.parse({})).toMatchObject({ commissionPercent: 5, bankTransferEnabled: false }))
  it('looks again only when the product itself changes', () => {
    const before = { categoryId: 'a', name: 'Rice', brand: '', description: '', images: [], unit: 'kg' as const, gstPercent: 5, hsn: '1006', specs: [{ label: 'Grade', value: 'A' }] }
    expect(rules.needsReview(before, { ...before, specs: [{ value: 'A', label: 'Grade' }] })).toBe(false)
    expect(rules.needsReview(before, { ...before, name: 'Wheat' })).toBe(true)
  })
})

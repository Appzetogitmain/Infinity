import { describe, expect, it } from 'vitest'
import { b2bBuyerInputSchema, b2bListingInputSchema, b2bPromotionInputSchema, b2bPurchaseStates, b2bPurchaseStatusSchema, b2bSettingsSchema, b2bStockItemInputSchema, unitPriceOf } from '@contracts/b2b'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { b2bFlow, clockFlow, quotedFlow } from '../b2b.flow'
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
  it('spreads the best offer over the lines, before GST', () => {
    const deal = { percent: 10, minOrderPaise: 0, maxDiscountPaise: null }
    const lines = rules.withBestDeal([rules.lineOf(rice, 100), rules.lineOf({ ...rice, pricePaise: 333, tiers: [] }, 7)], [deal, { ...deal, percent: 50, minOrderPaise: 10_000_000 }])
    const bill = rules.billOf(lines)
    expect(bill.goodsPaise).toBe(502_331)
    expect(bill.discountPaise).toBe(50_233)
    expect(bill.gstPaise).toBe(lines.reduce((sum, line) => sum + rules.gstOf(line.amountPaise - line.discountPaise, 5), 0))
    expect(bill.totalPaise).toBe(502_331 - 50_233 + bill.gstPaise)
  })
  it('keeps an offer to its largest discount', () => {
    const [line] = rules.withBestDeal([rules.lineOf(rice, 100)], [{ percent: 50, minOrderPaise: 0, maxDiscountPaise: 1_000 }])
    expect(line?.discountPaise).toBe(1_000)
  })
})

describe('what a supplier owes', () => {
  const money = { totalPaise: 1_000_000, advancePaise: 300_000, paidPaise: 0 }
  it('is the advance first and the rest on arrival', () => {
    expect(rules.dueOf('placed', money)).toBe(0)
    expect(rules.dueOf('accepted', money)).toBe(300_000)
    expect(rules.dueOf('dispatched', { ...money, paidPaise: 300_000 })).toBe(0)
    expect(rules.dueOf('arrived', { ...money, paidPaise: 300_000 })).toBe(700_000)
    expect(rules.dueOf('cancelled', money)).toBe(0)
  })
  it('has no advance when the admin switched it off', () => {
    expect(rules.advanceOf(1_000_001, { advanceEnabled: true, advancePercent: 30 })).toBe(300_001)
    expect(rules.advanceOf(1_000_001, { advanceEnabled: false, advancePercent: 30 })).toBe(0)
  })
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
    expect(() => defineOrderFlow(clockFlow)).not.toThrow()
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
    expect(rules.adminNext('dispatched')).toEqual(['arrived', 'delivered', 'cancelled'])
    expect(rules.adminNext('delivered')).toEqual([])
  })
  it('offers an admin only steps the flow allows', () => {
    for (const state of b2bPurchaseStates) for (const next of rules.purchaseNext(state)) expect(b2bFlow.transitions[state]).toContain(next)
    // Only the supplier says that a purchase was received.
    expect(b2bPurchaseStates.flatMap(rules.purchaseNext)).not.toContain('delivered')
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
    expect(rules.startOfDay('2027-02-01').toISOString()).toBe('2027-01-31T18:30:00.000Z')
  })
})

describe('what is typed', () => {
  const product = { ...rice, categoryId: rice.id, moq: 100, stock: 10 }
  it('refuses price slabs that do not get cheaper with more', () => {
    expect(b2bStockItemInputSchema.safeParse(product).success).toBe(true)
    expect(b2bStockItemInputSchema.safeParse({ ...product, tiers: [{ minQuantity: 100, pricePaise: 4000 }] }).success).toBe(false)
    expect(b2bStockItemInputSchema.safeParse({ ...product, tiers: [{ minQuantity: 200, pricePaise: 5000 }] }).success).toBe(false)
  })
  it('needs a GST number of the same state', () => {
    const buyer = { companyName: 'Test Foods', businessType: 'Retailer', contactName: 'Test Person', address: { line: '1 Test Road', city: 'Indore', stateCode: '23', pincode: '452001' } }
    expect(b2bBuyerInputSchema.safeParse({ ...buyer, gstin: '23aaaaa0000a1z5' }).success).toBe(true)
    expect(b2bBuyerInputSchema.safeParse({ ...buyer, gstin: '27AAAAA0000A1Z5' }).success).toBe(false)
    expect(b2bBuyerInputSchema.safeParse({ ...buyer, gstin: '123' }).success).toBe(false)
  })
  it('has words for the home page in settings saved before they existed', () => {
    const old = { ...b2bSettingsSchema.parse({}), texts: undefined }
    expect(b2bSettingsSchema.parse(old).texts).toMatchObject({ bannerButton: 'Shop now', rfqButton: 'Request quotations' })
  })
  it('lets an admin hide a line but not empty a button', () => {
    expect(b2bSettingsSchema.safeParse({ texts: { searchHint: '', rfqText: '' } }).success).toBe(true)
    expect(b2bSettingsSchema.safeParse({ texts: { rfqButton: ' ' } }).success).toBe(false)
  })
  it('has settings before an admin saves any', () => expect(b2bSettingsSchema.parse({})).toMatchObject({ advanceEnabled: true, advancePercent: 30, confirmDays: 3 }))
  it('adds a new part of the home page to settings saved before it existed', () => {
    const { sections } = b2bSettingsSchema.parse({ sections: [{ key: 'rfq', title: 'Ask', isShown: false }] })
    expect(sections[0]).toMatchObject({ key: 'rfq', title: 'Ask' })
    expect(sections.map(({ key }) => key)).toContain('offers')
    expect(b2bSettingsSchema.parse({}).sections.find(({ key }) => key === 'rfq')?.isShown).toBe(false)
    expect(b2bSettingsSchema.safeParse({ sections: [sections[0], sections[0]] }).success).toBe(false)
  })
  it('keeps settings readable for the first release, which knows no offers', () => {
    const settings = b2bSettingsSchema.parse({})
    const kept = rules.toStored(settings)
    expect(kept.sections.map(({ key }) => key)).toEqual(['banners', 'categories', 'rfq', 'featured', 'suppliers', 'newest'])
    expect(b2bSettingsSchema.parse(rules.fromStored(JSON.parse(JSON.stringify(kept))))).toEqual(settings)
    expect(b2bSettingsSchema.parse(rules.fromStored({}))).toEqual(settings)
  })
  it('lets a supplier set only price and quantity', () => {
    expect(b2bListingInputSchema.parse({ moq: 50, pricePaise: 100, stock: 999, name: 'Other' })).toEqual({ moq: 50, pricePaise: 100, tiers: [], leadDays: 3, isActive: true })
  })
  it('needs a reason to refuse and a transport to ship', () => {
    expect(b2bPurchaseStatusSchema.safeParse({ to: 'packed' }).success).toBe(true)
    expect(b2bPurchaseStatusSchema.safeParse({ to: 'rejected' }).success).toBe(false)
    expect(b2bPurchaseStatusSchema.safeParse({ to: 'dispatched' }).success).toBe(false)
  })
  it('refuses an offer that ends before it starts', () => {
    const offer = { title: 'New year', percent: 10, startsOn: '2027-01-02', endsOn: '2027-01-01' }
    expect(b2bPromotionInputSchema.safeParse(offer).success).toBe(false)
    expect(b2bPromotionInputSchema.safeParse({ ...offer, endsOn: '2027-01-02' }).success).toBe(true)
  })
})

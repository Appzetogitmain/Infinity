import { describe, expect, it } from 'vitest'
import { cleanNumber, defaultDocumentLists, documentListsSchema, numberProblem, partnerServices, rulesFor } from '@contracts/partners'
import { askedOf, isLocked, missingPapers, offersOf, partsOf, storedPath, uncheckedPapers, uploadProblems } from './partner-rules'

const now = new Date('2026-12-26T06:00:00Z')
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])
const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])
const sent = (key: string, more: Partial<{ status: string; expiresOn: string | null }> = {}) => ({ key, status: 'pending', expiresOn: null, ...more })
const common = ['pan', 'aadhaar', 'owner_photo', 'bank_proof', 'address_proof'].map((key) => sent(key))

describe('the lists of papers', () => {
  it('has a list for every partner and every service, and passes its own check', () => {
    expect(documentListsSchema.parse(defaultDocumentLists)).toEqual(defaultDocumentLists)
    for (const service of partnerServices) expect(rulesFor(defaultDocumentLists, service).map((r) => r.key)).toContain('pan')
  })

  it('asks a restaurant for its food licence and others not', () => {
    expect(rulesFor(defaultDocumentLists, 'restaurant').map((r) => r.key)).toContain('fssai')
    expect(rulesFor(defaultDocumentLists, 'laundry').map((r) => r.key)).not.toContain('fssai')
  })

  it('asks a paper once when a service repeats a common one', () => {
    const lists = { ...defaultDocumentLists, fitness: [defaultDocumentLists.all![0]!] }
    expect(rulesFor(lists, 'fitness').filter((r) => r.key === 'pan')).toHaveLength(1)
  })
})

describe('what must be there before it is sent', () => {
  it('names every required paper that is missing', () => {
    expect(Object.keys(missingPapers(defaultDocumentLists, 'restaurant', common, now))).toEqual(['fssai'])
    expect(missingPapers(defaultDocumentLists, 'restaurant', [...common, sent('fssai')], now)).toEqual({})
  })

  it('counts a refused or expired paper as missing', () => {
    const papers = [...common, sent('fssai', { expiresOn: '2026-12-25' })]
    expect(missingPapers(defaultDocumentLists, 'restaurant', papers, now)).toHaveProperty('fssai')
    const refused = [...common.slice(1), sent('pan', { status: 'rejected' }), sent('fssai')]
    expect(missingPapers(defaultDocumentLists, 'restaurant', refused, now)).toHaveProperty('pan')
  })

  it('names the papers that nobody has looked at, and only those of this service', () => {
    const papers = [sent('pan'), sent('aadhaar', { status: 'approved' }), sent('bank_proof', { status: 'rejected' }), sent('fssai')]
    expect(uncheckedPapers(defaultDocumentLists, 'restaurant', papers)).toHaveLength(2)
    expect(uncheckedPapers(defaultDocumentLists, 'laundry', papers)).toHaveLength(1)
    expect(uncheckedPapers(defaultDocumentLists, 'laundry', [sent('pan', { status: 'approved' })])).toEqual([])
  })
})

describe('a paper that is sent', () => {
  const problems = (key: string, number: string, bytes = jpg, expiresOn = '') =>
    uploadProblems(askedOf(defaultDocumentLists, key)!, { number: cleanNumber(number), expiresOn }, bytes, now)

  it('takes a photo or a PDF, told by its first bytes', () => {
    expect(problems('address_proof', '', pdf)).toEqual({})
    expect(problems('address_proof', '', new Uint8Array([1, 2, 3]))).toHaveProperty('file')
    expect(problems('owner_photo', '', pdf)).toHaveProperty('file')
  })

  it('checks the shape of a number', () => {
    expect(problems('pan', 'abcde 1234 f')).toEqual({})
    expect(problems('pan', '')).toHaveProperty('number')
    expect(problems('pan', '12345')).toHaveProperty('number')
    expect(numberProblem('fssai', '12345678901234')).toBe('')
    expect(numberProblem('gst', '23ABCDE1234F1Z5')).toBe('')
  })

  it('never takes a whole Aadhaar number', () => {
    expect(problems('aadhaar', '1234')).toEqual({})
    expect(problems('aadhaar', '123456789012')).toHaveProperty('number')
  })

  it('refuses a licence that has expired', () => {
    expect(problems('fssai', '12345678901234', pdf, '2026-12-25')).toHaveProperty('expiresOn')
    expect(problems('fssai', '12345678901234', pdf, '')).toHaveProperty('expiresOn')
    expect(problems('fssai', '12345678901234', pdf, '2026-12-26')).toEqual({})
  })

  it('keeps an approved paper until it is about to end', () => {
    expect(isLocked({ status: 'approved', expiresOn: null }, now)).toBe(true)
    expect(isLocked({ status: 'approved', expiresOn: '2027-12-31' }, now)).toBe(true)
    expect(isLocked({ status: 'approved', expiresOn: '2027-01-10' }, now)).toBe(false)
    expect(isLocked({ status: 'pending', expiresOn: null }, now)).toBe(false)
  })

  it('stores it under names that the sender did not choose', () => {
    const place = storedPath('0199a000-0000-7000-8000-000000000001', 'pan', jpg, '.jpg')
    expect(partsOf(place)).toHaveLength(4)
    expect(partsOf('partner-documents/../../x.jpg')).toBeUndefined()
  })
})

describe('what a partner offers', () => {
  it('keeps only offers that exist and asks for one', () => {
    expect(offersOf('laundry', ['Ironing', 'Flying'])).toEqual({ offers: ['Ironing'], isMissing: false })
    expect(offersOf('laundry', []).isMissing).toBe(true)
    expect(offersOf('restaurant', []).isMissing).toBe(false)
  })
})

import { describe, expect, it } from 'vitest'
import { documentTypeInputSchema, uploadDocumentSchema } from '@contracts/food/documents'
import { fileLabel, formatOfBytes, formatOfPath, hasExpired, kindWords, partsOf, storedPath, type Owner } from '../documents.rules'

const bytes = (...start: number[]) => Uint8Array.from([...start, 1, 2, 3])
const pdf = bytes(0x25, 0x50, 0x44, 0x46, 0x2d)
const restaurant: Owner = { kind: 'restaurant', id: '019b0000-0000-7000-8000-000000000001' }
const typeId = '019b0000-0000-7000-8000-000000000002'

describe('what a file is', () => {
  it('reads the kind from the bytes, not from a name', () => {
    expect(formatOfBytes(pdf)).toMatchObject({ kind: 'pdf', extension: '.pdf' })
    expect(formatOfBytes(bytes(0xff, 0xd8, 0xff))).toMatchObject({ kind: 'image', contentType: 'image/jpeg' })
    expect(formatOfBytes(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toMatchObject({ extension: '.png' })
  })

  it('refuses anything else, such as a web page or an empty file', () => {
    expect(formatOfBytes(new TextEncoder().encode('<html><script>'))).toBeUndefined()
    expect(formatOfBytes(new Uint8Array())).toBeUndefined()
  })

  it('says which kinds are allowed', () => {
    expect(kindWords(['pdf', 'image'])).toBe('a JPG or PNG photo or a PDF')
    expect(kindWords(['pdf'])).toBe('a PDF')
  })
})

describe('where a paper is kept', () => {
  const filePath = storedPath(restaurant, typeId, pdf, '.pdf')

  it('makes the path from ids and the bytes only', () => {
    expect(filePath).toMatch(new RegExp(`^food-documents/restaurant/${restaurant.id}/${typeId}/[0-9a-f]{32}\\.pdf$`))
    expect(storedPath(restaurant, typeId, pdf, '.pdf')).toBe(filePath)
    expect(storedPath(restaurant, typeId, bytes(0xff, 0xd8, 0xff), '.jpg')).not.toBe(filePath)
  })

  it('finds its own paths again and knows their kind', () => {
    expect(partsOf(filePath)).toHaveLength(5)
    expect(formatOfPath(filePath)?.contentType).toBe('application/pdf')
  })

  it('refuses a path that is not ours or climbs out of the folder', () => {
    expect(partsOf('food-documents/restaurant/../../../.env')).toBeUndefined()
    expect(partsOf(`public/food/${restaurant.id}/${typeId}/a.pdf`)).toBeUndefined()
    expect(partsOf(`food-documents/restaurant/${restaurant.id}/${typeId}/..`)).toBeUndefined()
    expect(partsOf(`food-documents/restaurant/${restaurant.id}/${typeId}/a/b.pdf`)).toBeUndefined()
    expect(partsOf('')).toBeUndefined()
  })
})

describe('the name that is shown', () => {
  it('drops folders and control characters', () => {
    expect(fileLabel('C:\\Users\\me\\licence.pdf')).toBe('licence.pdf')
    expect(fileLabel('../../etc/passwd')).toBe('passwd')
    expect(fileLabel('pan\r\ncard.jpg')).toBe('pancard.jpg')
  })

  it('is never empty or endless', () => {
    expect(fileLabel('  ')).toBe('document')
    expect(fileLabel('a'.repeat(500))).toHaveLength(120)
  })
})

describe('expiry', () => {
  it('is valid through its last day in Indian time', () => {
    // 18:29 UTC on the 31st is 23:59 in India; one minute later it is the 1st there.
    expect(hasExpired('2027-03-31', new Date('2027-03-31T18:29:00Z'))).toBe(false)
    expect(hasExpired('2027-03-31', new Date('2027-03-31T18:30:00Z'))).toBe(true)
    expect(hasExpired('2027-04-01', new Date('2027-03-31T18:30:00Z'))).toBe(false)
  })
})

describe('contracts', () => {
  const type = { ownerKind: 'restaurant', name: 'FSSAI licence' }

  it('needs at least one kind of file, and keeps them in one order without repeats', () => {
    expect(documentTypeInputSchema.safeParse({ ...type, allowedKinds: [] }).success).toBe(false)
    expect(documentTypeInputSchema.parse({ ...type, allowedKinds: ['pdf', 'image', 'pdf'] }).allowedKinds).toEqual(['image', 'pdf'])
    expect(documentTypeInputSchema.safeParse({ ...type, allowedKinds: ['exe'] }).success).toBe(false)
  })

  it('takes the form fields of an upload, where an empty box is an empty text', () => {
    expect(uploadDocumentSchema.parse({ typeId, number: ' 123 ', expiresOn: '' })).toEqual({ typeId, number: '123', expiresOn: '' })
    expect(uploadDocumentSchema.parse({ typeId })).toEqual({ typeId, number: '', expiresOn: '' })
    expect(uploadDocumentSchema.safeParse({ typeId, expiresOn: '31/03/2027' }).success).toBe(false)
    expect(uploadDocumentSchema.safeParse({ typeId: 'fssai' }).success).toBe(false)
  })
})

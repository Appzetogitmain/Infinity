import { describe, expect, it } from 'vitest'
import { documentTypeInputSchema, documentTypeOrderSchema, requiredDocumentSchema } from '@contracts/food/documents'
import { missingDetails } from '../documents.rules'

const licence = { name: 'Food licence', numberLabel: '', askNumber: true, askExpiry: true }

describe('what must be sent beside the file', () => {
  it('names what the sender left out', () => {
    expect(missingDetails(licence, { number: '', expiresOn: '' })).toEqual({
      number: 'Enter the Food licence number.',
      expiresOn: 'Enter the last day it is valid.',
    })
    expect(missingDetails({ ...licence, numberLabel: 'FSSAI number' }, { number: '', expiresOn: '2027-03-31' })).toEqual({
      number: 'Enter the FSSAI number.',
    })
  })

  it('is content when everything is there, or nothing is asked', () => {
    expect(missingDetails(licence, { number: '12345678901234', expiresOn: '2027-03-31' })).toEqual({})
    expect(missingDetails({ ...licence, askNumber: false, askExpiry: false }, { number: '', expiresOn: '' })).toEqual({})
  })

  it('asks for neither until an admin says so, also from an older server', () => {
    expect(documentTypeInputSchema.parse({ ownerKind: 'restaurant', name: 'PAN card', allowedKinds: ['pdf'] })).toMatchObject({
      askNumber: false, numberLabel: '', askExpiry: false,
    })
    const old = { typeId: '019b0000-0000-7000-8000-000000000001', name: 'PAN card', description: '', isRequired: true, allowedKinds: ['pdf'], document: null }
    expect(requiredDocumentSchema.parse(old)).toMatchObject({ askNumber: false, askExpiry: false })
  })

  it('needs at least one document to put in order', () => {
    expect(documentTypeOrderSchema.safeParse({ ownerKind: 'driver', ids: [] }).success).toBe(false)
  })
})

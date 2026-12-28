import { describe, expect, it } from 'vitest'
import { addDays, today } from '../days'
import { fileLabel, formatOfBytes, placeOf } from '../files'
import { nextVaccination } from '../pets.rules'
import { approvalProblem, isExpired, needsNewApproval } from '../providers.rules'

const TODAY = '2026-12-26'

describe('days', () => {
  it('are those of India', () => {
    expect(today(new Date('2026-12-25T18:29:59Z'))).toBe('2026-12-25')
    expect(today(new Date('2026-12-25T18:30:00Z'))).toBe('2026-12-26')
    expect(addDays('2026-12-26', 30)).toBe('2027-01-25')
  })
})

describe('the next vaccination of a pet', () => {
  it('is the one that ends first', () => {
    const given = [{ title: 'DHPP', validUntil: '2027-06-01' }, { title: 'Rabies', validUntil: '2027-02-01' }]
    expect(nextVaccination(given, TODAY)).toEqual({ name: 'Rabies', validUntil: '2027-02-01', isOverdue: false })
  })

  it('forgets an old dose after the same vaccine was given again', () => {
    const given = [{ title: 'rabies ', validUntil: '2026-02-01' }, { title: 'Rabies', validUntil: '2027-02-01' }]
    expect(nextVaccination(given, TODAY)).toMatchObject({ validUntil: '2027-02-01', isOverdue: false })
  })

  it('is overdue from the day after its last day', () => {
    expect(nextVaccination([{ title: 'Rabies', validUntil: TODAY }], TODAY)?.isOverdue).toBe(false)
    expect(nextVaccination([{ title: 'Rabies', validUntil: '2026-12-25' }], TODAY)?.isOverdue).toBe(true)
    expect(nextVaccination([], TODAY)).toBeNull()
  })
})

describe('approving a partner', () => {
  const vet = { works: ['veterinary' as const], vetName: 'Dr. Rao', registrationNumber: 'MH-1', registrationUntil: '2027-03-31' }

  it('needs the papers for their kind of work', () => {
    expect(approvalProblem(vet, ['identity'], TODAY)).toContain('vet registration')
    expect(approvalProblem(vet, ['identity', 'vet_registration'], TODAY)).toBe('')
    expect(approvalProblem({ works: ['grooming'], registrationUntil: null }, ['identity'], TODAY)).toBe('')
    expect(approvalProblem({ works: ['walking'], registrationUntil: null }, ['other'], TODAY)).toContain('identity')
  })

  it('needs a registration that is still valid', () => {
    expect(isExpired({ ...vet, registrationUntil: TODAY }, TODAY)).toBe(false)
    expect(isExpired({ ...vet, registrationUntil: '2026-12-25' }, TODAY)).toBe(true)
    expect(isExpired({ works: ['grooming'], registrationUntil: null }, TODAY)).toBe(false)
    expect(approvalProblem({ ...vet, registrationUntil: '2026-12-25' }, ['identity', 'vet_registration'], TODAY)).toContain('ended')
  })

  it('is asked again when the work or the registration changed, not for the order of the list', () => {
    const both = { ...vet, works: ['veterinary' as const, 'grooming' as const] }
    expect(needsNewApproval(both, { ...both, works: ['grooming', 'veterinary'] })).toBe(false)
    expect(needsNewApproval(vet, both)).toBe(true)
    expect(needsNewApproval(vet, { ...vet, registrationNumber: 'MH-2' })).toBe(true)
  })
})

describe('files', () => {
  it('are known by their bytes, not by their name', () => {
    expect(formatOfBytes(Buffer.from('%PDF-1.7'))?.extension).toBe('.pdf')
    expect(formatOfBytes(Buffer.from('RIFF0000WEBPVP8 '))?.extension).toBe('.webp')
    expect(formatOfBytes(Buffer.from('<script>'))).toBeUndefined()
    expect(formatOfBytes(Buffer.alloc(0))).toBeUndefined()
  })

  it('never leave the folder of the module', () => {
    for (const path of ['../.env', 'pet-care/providers/../../x', '/etc/passwd', '']) expect(() => placeOf(path), path).toThrow('not found')
    expect(fileLabel('C:\\papers\\licence\u0000.pdf')).toBe('licence.pdf')
    expect(fileLabel('')).toBe('document')
  })
})

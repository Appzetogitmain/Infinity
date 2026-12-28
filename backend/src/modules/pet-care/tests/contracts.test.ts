import { describe, expect, it } from 'vitest'
import { bookServiceSchema, browseProvidersSchema, healthRecordInputSchema, petInputSchema, requestWalkSchema } from '@contracts/pet-care'
import { petCareSettingsSchema, updateIncidentSchema } from '@contracts/pet-care/admin'
import {
  checkInSchema, finishBookingSchema, hoursSchema, providerInputSchema, requiredDocuments, serviceInputSchema,
} from '@contracts/pet-care/partner'

const id = '0190a0b0-0000-7000-8000-000000000001'
const other = '0190a0b0-0000-7000-8000-000000000002'
const address = { line: '12 Park Street', city: 'Ahmedabad', pincode: '380001', location: { latitude: 23, longitude: 72 } }
const accepts = (schema: { safeParse: (value: unknown) => { success: boolean } }, value: unknown) => schema.safeParse(value).success

const provider = {
  works: ['grooming'], name: 'Happy Paws', ownerName: 'Test Owner', phone: '9999900003', addressLine: '12 Park Street',
  city: 'Ahmedabad', state: 'Gujarat', pincode: '380001', location: address.location, species: ['dog', 'cat'],
}

describe('a pet', () => {
  const pet = { name: 'Bruno', species: 'dog', size: 'large', temperament: 'calm' }
  it('needs only a few answers', () => {
    expect(petInputSchema.parse(pet)).toMatchObject({ weightGrams: null, birthDate: null, microchip: '' })
    expect(accepts(petInputSchema, { ...pet, microchip: '123' })).toBe(false)
  })
  it('has a vaccination only with both of its days, in order', () => {
    const shot = { kind: 'vaccination', title: 'Rabies', happenedOn: '2026-12-01', validUntil: '2027-12-01' }
    expect(accepts(healthRecordInputSchema, shot)).toBe(true)
    expect(accepts(healthRecordInputSchema, { ...shot, validUntil: '' })).toBe(false)
    expect(accepts(healthRecordInputSchema, { ...shot, validUntil: '2026-11-01' })).toBe(false)
    expect(accepts(healthRecordInputSchema, { kind: 'allergy', title: 'Chicken' })).toBe(true)
  })
})

describe('a provider', () => {
  it('who is a vet must be registered', () => {
    const vet = { ...provider, works: ['veterinary'] }
    expect(accepts(providerInputSchema, provider)).toBe(true)
    expect(accepts(providerInputSchema, vet)).toBe(false)
    const registered = { ...vet, vetName: 'Dr Test', registrationNumber: 'GJ-1', registrationUntil: '2028-03-31' }
    expect(accepts(providerInputSchema, registered)).toBe(true)
    expect(requiredDocuments(['grooming', 'veterinary'])).toContain('vet_registration')
    expect(requiredDocuments(['walking'])).toEqual(['identity'])
  })
  it('who walks dogs says how far they go', () => {
    expect(accepts(providerInputSchema, { ...provider, works: ['walking'] })).toBe(false)
    expect(accepts(providerInputSchema, { ...provider, works: ['walking'], homeRadiusKm: 5 })).toBe(true)
  })
  it('has open times that do not overlap', () => {
    const morning = { weekday: 1, kind: 'center', from: '09:00', to: '13:00' }
    const week = (...list: object[]) => accepts(hoursSchema, { week: list, closedDays: [] })
    expect(week(morning, { ...morning, from: '13:00', to: '18:00' })).toBe(true)
    expect(week(morning, { ...morning, from: '12:00', to: '18:00' })).toBe(false)
    expect(week(morning, { ...morning, kind: 'home' })).toBe(true)
    expect(week({ ...morning, kind: 'emergency', from: '00:00', to: '24:00' })).toBe(true)
    expect(week({ ...morning, to: '08:00' })).toBe(false)
  })
  it('has one price for each animal and size', () => {
    const price = { species: 'dog', size: 'small', pricePaise: 50_000, minutes: 45 }
    const service = { type: 'bathing', name: 'Bath', places: ['van'], prices: [price, { ...price, size: 'large' }] }
    expect(accepts(serviceInputSchema, service)).toBe(true)
    expect(accepts(serviceInputSchema, { ...service, prices: [price, price] })).toBe(false)
    expect(accepts(serviceInputSchema, { ...service, type: 'checkup' })).toBe(false)
  })
})

describe('a booking', () => {
  const booking = { petId: id, serviceId: id, place: 'center', startsAt: '2027-01-05T10:00:00Z', expectedTotalPaise: 50_000 }
  it('has an address only for a visit at home, and shares no health records by itself', () => {
    expect(bookServiceSchema.parse(booking).shareHealth).toBe(false)
    expect(accepts(bookServiceSchema, { ...booking, place: 'home' })).toBe(false)
    expect(accepts(bookServiceSchema, { ...booking, place: 'home', address })).toBe(true)
    expect(accepts(bookServiceSchema, { ...booking, address })).toBe(false)
  })
  it('starts only with the right pet', () => {
    expect(accepts(checkInSchema, { isRightPet: false, isVaccinationChecked: true })).toBe(false)
  })
  it('keeps the vaccine, its batch and its day together', () => {
    const vaccine = { name: 'Rabies', batch: 'B-12', validUntil: '2028-01-05' }
    expect(accepts(finishBookingSchema, { vaccine })).toBe(true)
    expect(accepts(finishBookingSchema, { vaccine: { ...vaccine, batch: '' } })).toBe(false)
  })
  it('reads switches from an address line', () => {
    const query = { work: 'grooming' }
    expect(browseProvidersSchema.parse(query).atHome).toBe(false)
    expect(browseProvidersSchema.parse({ ...query, atHome: 'true' }).atHome).toBe(true)
    expect(browseProvidersSchema.parse({ ...query, atHome: 'false' }).atHome).toBe(false)
  })
})

describe('a walk', () => {
  const walk = { petIds: [id], minutes: 30, startsAt: '2027-01-05T10:00:00Z', address, expectedTotalPaise: 20_000 }
  it('is 20, 30 or 60 minutes, with each dog once', () => {
    expect(requestWalkSchema.parse(walk).allowsGroup).toBe(false)
    expect(accepts(requestWalkSchema, { ...walk, minutes: 45 })).toBe(false)
    expect(accepts(requestWalkSchema, { ...walk, petIds: [id, id] })).toBe(false)
    expect(accepts(requestWalkSchema, { ...walk, petIds: [id, other] })).toBe(true)
  })
})

describe('the admin', () => {
  it('starts with the limits of the PRD, and walks that are not offered yet', () => {
    const settings = petCareSettingsSchema.parse({})
    expect(settings).toMatchObject({ replyMinutes: 30, walkSearchMinutes: 15, freeCancelHours: 6 })
    expect(settings.walkPrices[30]).toEqual({ pricePaise: 0, extraPetPaise: 0 })
    expect(petCareSettingsSchema.parse(JSON.parse(JSON.stringify(settings)))).toEqual(settings)
  })
  it('writes what was done before an incident is closed', () => {
    expect(accepts(updateIncidentSchema, { status: 'closed' })).toBe(false)
    expect(accepts(updateIncidentSchema, { status: 'working' })).toBe(true)
  })
})

import { describe, expect, it } from 'vitest'
import { ambulanceInputSchema, bookSchema, chatInputSchema, doctorInputSchema, healthcareBannersSchema, healthcareHomeSchema, healthcareSettingsSchema, homeSections, services, specialties, offerInputSchema, recordInputSchema } from '@contracts/healthcare'
import { howToTake, intakeInputSchema, prescriptionInputSchema } from '@contracts/healthcare/medical'
import { startOfDate } from '@/core/booking/hours'
import { defineOrderFlow } from '@/core/orders/order-flow'
import { healthcareFlow } from '../healthcare.flow'
import { photoEnding } from '../photos'
import { typeOfBytes } from '../records.service'
import { escape, prescriptionPage } from '../prescription.page'
import { callWindow, canReadChat, canWriteChat, clinicReadsIntake, doctorOpen, dueOf, earningsOf, freeStarts, freeUnitStarts, judgeCoupon, lateFee, needsNewCheck, prescriptionBlocked, settle, withdrawalBefore } from '../rules'

const HOUR = 3_600_000
/** A Monday. */
const date = '2026-12-28'
const at = (hour: number) => startOfDate(date) + hour * HOUR
const span = (from: number, to: number) => ({ start: at(from), end: at(to) })
const week = (open: string, close: string) => ({ Monday: [{ open, close }] })

describe('free times of a doctor', () => {
  const place = { hours: week('10:00', '14:00'), exceptions: [] }

  it('uses the hours of the clinic when the doctor has none', () => {
    expect(doctorOpen(date, place, { hours: null, exceptions: [] })).toEqual([span(10, 14)])
  })
  it('is never open while the clinic is closed', () => {
    expect(doctorOpen(date, place, { hours: week('12:00', '18:00'), exceptions: [] })).toEqual([span(12, 14)])
    const closed = { ...place, exceptions: [{ date, slots: [], reason: 'Holiday' }] }
    expect(doctorOpen(date, closed, { hours: week('12:00', '18:00'), exceptions: [] })).toEqual([])
  })
  it('respects a day off of the doctor', () => {
    expect(doctorOpen(date, place, { hours: null, exceptions: [{ date, slots: [], reason: '' }] })).toEqual([])
  })
  it('leaves out what is taken, over, or longer than the day', () => {
    const starts = (busy: { start: number; end: number }[], earliest = 0) => freeStarts([span(10, 14)], busy, 60, earliest).map(({ start }) => start)
    expect(starts([])).toEqual([at(10), at(11), at(12), at(13)])
    expect(starts([span(11, 12)])).toEqual([at(10), at(12), at(13)])
    expect(starts([], at(11) + 1)).toEqual([at(12), at(13)])
    expect(freeStarts([span(10, 11)], [], 90, 0)).toEqual([])
  })
})

describe('money', () => {
  const terms = { paidPaise: 50_000, startAt: new Date(at(12)), freeCancelHours: 2, lateFeeBps: 2_000, mode: 'clinic', clinicJoinedAt: null }

  it('keeps a fee only for a late cancel of a confirmed and paid appointment', () => {
    expect(lateFee(terms, 'confirmed', new Date(at(10)))).toBe(0)
    expect(lateFee(terms, 'confirmed', new Date(at(10) + 1))).toBe(10_000)
    expect(lateFee(terms, 'requested', new Date(at(11)))).toBe(0)
    expect(lateFee({ ...terms, paidPaise: 0 }, 'confirmed', new Date(at(11)))).toBe(0)
  })
  it('keeps nothing when the doctor did not come to the online consultation', () => {
    const online = { ...terms, mode: 'video' }
    expect(lateFee(online, 'confirmed', new Date(at(11)))).toBe(10_000)
    expect(lateFee(online, 'confirmed', new Date(at(12)))).toBe(0)
    expect(lateFee({ ...online, clinicJoinedAt: new Date(at(12)) }, 'confirmed', new Date(at(12) + 1))).toBe(10_000)
  })
  it('settles online and at the clinic', () => {
    expect(settle(50_000, 50_000, 1_000)).toEqual({ collectPaise: 0, refundPaise: 0, commissionPaise: 5_000, clinicPaise: 45_000 })
    // The clinic took the cash, so it owes the commission.
    expect(settle(50_000, 0, 1_000)).toEqual({ collectPaise: 50_000, refundPaise: 0, commissionPaise: 5_000, clinicPaise: -5_000 })
  })
  it('lets the platform pay a coupon, not the clinic', () => {
    // A fee of 500, 100 off, 10% commission on the full fee. The clinic gets 450 in both cases.
    expect(settle(40_000, 40_000, 1_000, 10_000)).toEqual({ collectPaise: 0, refundPaise: 0, commissionPaise: 5_000, clinicPaise: 45_000 })
    expect(settle(40_000, 0, 1_000, 10_000)).toEqual({ collectPaise: 40_000, refundPaise: 0, commissionPaise: 5_000, clinicPaise: 5_000 })
  })
  it('tells the clinic what an appointment brought, the same as the settlement', () => {
    for (const [fee, paid, coupon] of [[50_000, 50_000, 0], [50_000, 0, 0], [40_000, 40_000, 10_000], [40_000, 0, 10_000]] as const) {
      const bill = settle(fee, paid, 1_000, coupon)
      const row = { paidPaise: paid, collectedPaise: bill.collectPaise, refundPaise: bill.refundPaise, commissionPaise: bill.commissionPaise, couponPaise: coupon }
      expect(earningsOf(row, true)).toEqual({
        feesPaise: 50_000, commissionPaise: 5_000, earnedPaise: 45_000, collectedPaise: bill.collectPaise, balancePaise: bill.clinicPaise,
      })
    }
    // Cancelled with everything back, and one that kept a late fee of 100 with 10% commission.
    const ended = { paidPaise: 40_000, collectedPaise: 0, refundPaise: 40_000, commissionPaise: 0, couponPaise: 10_000 }
    expect(earningsOf(ended, false)).toMatchObject({ feesPaise: 0, earnedPaise: 0, balancePaise: 0 })
    expect(earningsOf({ ...ended, refundPaise: 30_000, commissionPaise: 1_000 }, false)).toMatchObject({ feesPaise: 10_000, earnedPaise: 9_000, balancePaise: 9_000 })
  })
  it('judges a coupon', () => {
    const coupon = {
      placeId: null, usedFor: 'doctor', discountType: 'percent', percentBps: 2_000, flatPaise: 0, maxDiscountPaise: 0, minOrderPaise: 0, isFirstOrderOnly: true,
      usageLimit: 2, perUserLimit: 1, startsAt: null, endsAt: null, isActive: true,
    }
    const use = { placeId: 'a', usedFor: 'doctor' as const, amountPaise: 50_050, previousOrders: 0, timesUsed: 0, everyUse: 0 }
    expect(judgeCoupon(coupon, use)).toEqual({ discountPaise: 10_000, message: '' })
    for (const other of [{ usedFor: 'care' as const }, { previousOrders: 1 }, { timesUsed: 1 }, { everyUse: 2 }]) {
      expect(judgeCoupon(coupon, { ...use, ...other })).toMatchObject({ discountPaise: 0 })
    }
    expect(judgeCoupon({ ...coupon, placeId: 'b' }, use).discountPaise).toBe(0)
  })
  it('pays a request only after it was approved', () => {
    expect(withdrawalBefore('paid')).toEqual(['approved'])
    expect(withdrawalBefore('rejected')).toEqual(['requested', 'approved'])
  })
  it('has nothing to pay after the end', () => {
    expect(dueOf('confirmed', 50_000, 0)).toBe(50_000)
    expect(dueOf('confirmed', 50_000, 50_000)).toBe(0)
    expect(dueOf('cancelled', 50_000, 0)).toBe(0)
  })
  it('takes no commission and no late fee until an admin sets them', () => {
    expect(healthcareSettingsSchema.parse({})).toMatchObject({ commissionBps: 0, lateFeeBps: 0 })
  })
})

describe('care at home and check-ups', () => {
  const open = [span(10, 12)]
  const home = { atHome: true, minutes: 60, travelMinutes: 30 }
  const free = (units: { id: string; busy: { start: number; end: number }[] }[], work: typeof home, earliest = 0) =>
    freeUnitStarts(open, units, work, earliest).map(({ start, unitId }) => [start, unitId])

  it('starts a visit at home while the clinic is open, and keeps the way to the next one free', () => {
    expect(free([{ id: 'a', busy: [] }], home)).toEqual([[at(10), 'a'], [at(10.5), 'a'], [at(11), 'a'], [at(11.5), 'a']])
    // Until 11:30 with the way, so a visit from 11:00 on is too early.
    expect(free([{ id: 'a', busy: [{ start: at(10), end: at(11.5) }] }], home)).toEqual([[at(11.5), 'a']])
    // 10:00 to 11:30 with the way does not fit before a visit at 11:00.
    expect(free([{ id: 'a', busy: [span(11, 14)] }], home)).toEqual([])
  })
  it('takes the next one who is free', () => {
    expect(free([{ id: 'a', busy: [span(10, 14)] }, { id: 'b', busy: [] }], home)[0]).toEqual([at(10), 'b'])
  })
  it('ends a check-up while the clinic is open', () => {
    expect(free([{ id: 'a', busy: [] }], { atHome: false, minutes: 60, travelMinutes: 0 }, at(10) + 1)).toEqual([[at(10.5), 'a'], [at(11), 'a']])
  })
  it('needs a registration for clinical work, and tests for a check-up', () => {
    const input = { kind: 'attendant', name: 'Day attendant', pricePaise: 80_000, minutes: 480, capacity: 2 }
    expect(offerInputSchema.safeParse(input).success).toBe(true)
    expect(offerInputSchema.safeParse({ ...input, kind: 'nurse' }).success).toBe(false)
    const lab = { ...input, kind: 'checkup', council: 'NABL', registrationNumber: 'MC-1' }
    expect(offerInputSchema.safeParse(lab).success).toBe(false)
    expect(offerInputSchema.safeParse({ ...lab, tests: ['Blood sugar'] }).success).toBe(true)
  })
})

describe('online consultation and records', () => {
  it('opens the call 10 minutes early and closes it 15 minutes after the end', () => {
    expect(callWindow({ startAt: new Date(at(10)), endAt: new Date(at(11)) })).toEqual({ from: new Date(at(10) - 600_000), until: new Date(at(11) + 900_000) })
  })
  it('knows a record by its bytes, and keeps none without consent', () => {
    expect(typeOfBytes(Buffer.from('%PDF-1.7'))).toBe('application/pdf')
    expect(typeOfBytes(Buffer.from('<html>'))).toBeUndefined()
    const record = { title: 'Blood test', kind: 'report', patientName: 'Ravi' }
    expect(recordInputSchema.safeParse(record).success).toBe(false)
    expect(recordInputSchema.safeParse({ ...record, consent: 'yes' }).success).toBe(true)
  })
})

describe('checks', () => {
  const doctor = { name: 'Asha Rao', specialties: ['general' as const], qualification: 'MBBS', council: 'MP Medical Council', registrationNumber: 'MP-1' }

  it('checks a doctor again when the registration or specialty changes', () => {
    expect(needsNewCheck(doctor, doctor)).toBe(false)
    expect(needsNewCheck(doctor, { ...doctor, registrationNumber: 'MP-2' })).toBe(true)
    expect(needsNewCheck(doctor, { ...doctor, specialties: ['general', 'heart'] })).toBe(true)
    expect(needsNewCheck({ ...doctor, specialties: ['general', 'heart'] }, doctor)).toBe(false)
  })
  it('needs a registration number for every doctor', () => {
    const input = { ...doctor, experienceYears: 5, feePaise: 50_000, minutes: 15 }
    expect(doctorInputSchema.safeParse(input).success).toBe(true)
    expect(doctorInputSchema.safeParse({ ...input, registrationNumber: '' }).success).toBe(false)
  })
  it('drops symptoms that an app would send', () => {
    const parsed = bookSchema.parse({
      mode: 'clinic', doctorId: '01890000-0000-7000-8000-000000000000', startAt: '2026-12-28T05:00:00.000Z', payBy: 'clinic', expectedFeePaise: 0,
      patient: { name: 'Ravi', age: 30, phone: '9000000001', symptoms: 'Fever' },
    })
    expect(parsed.patient).not.toHaveProperty('symptoms')
  })
  it('has a valid flow and knows photos by their bytes', () => {
    expect(() => defineOrderFlow(healthcareFlow)).not.toThrow()
    expect(photoEnding(Uint8Array.of(0xff, 0xd8, 0xff, 0))).toBe('.jpg')
    expect(photoEnding(Uint8Array.from([...'<svg>'].map((one) => one.charCodeAt(0))))).toBeUndefined()
  })
})

describe('what the patient tells, and the prescription', () => {
  const endAt = new Date(at(11))
  const hoursAfter = (hours: number) => new Date(endAt.getTime() + hours * HOUR)
  const medicine = { name: 'Paracetamol <b>', dose: '500 mg', times: ['night' as const, 'morning' as const], food: 'after' as const, days: 1, note: '' }

  it('keeps nothing without consent, or without the approval of the doctor', () => {
    expect(intakeInputSchema.safeParse({ problem: 'Fever' }).success).toBe(false)
    expect(intakeInputSchema.safeParse({ problem: 'Fever', consent: 'yes' }).success).toBe(true)
    expect(prescriptionInputSchema.safeParse({ diagnosis: 'Fever' }).success).toBe(false)
    expect(prescriptionInputSchema.safeParse({ diagnosis: 'Fever', approved: 'yes', medicines: [medicine] }).success).toBe(true)
  })
  it('lets the clinic read it until 7 days after the visit', () => {
    expect(clinicReadsIntake('requested', endAt, hoursAfter(-5))).toBe(true)
    expect(clinicReadsIntake('completed', endAt, hoursAfter(167))).toBe(true)
    expect(clinicReadsIntake('completed', endAt, hoursAfter(169))).toBe(false)
    expect(clinicReadsIntake('cancelled', endAt, hoursAfter(-5))).toBe(false)
    expect(clinicReadsIntake('awaiting_payment', endAt, hoursAfter(-5))).toBe(false)
  })
  it('lets a prescription be written after the arrival, and changed for a day', () => {
    const visit = { status: 'arrived', hasDoctor: true, endAt, writtenAt: undefined }
    expect(prescriptionBlocked(visit, hoursAfter(0))).toBeNull()
    expect(prescriptionBlocked({ ...visit, status: 'confirmed' }, hoursAfter(0))).not.toBeNull()
    expect(prescriptionBlocked({ ...visit, hasDoctor: false }, hoursAfter(0))).not.toBeNull()
    expect(prescriptionBlocked(visit, hoursAfter(169))).not.toBeNull()
    expect(prescriptionBlocked({ ...visit, writtenAt: hoursAfter(0) }, hoursAfter(23))).toBeNull()
    expect(prescriptionBlocked({ ...visit, writtenAt: hoursAfter(0) }, hoursAfter(25))).not.toBeNull()
  })
  it('prints it without letting anybody put code on the page', () => {
    expect(howToTake(medicine)).toBe('Morning, Night. After food. 1 day')
    expect(howToTake({ ...medicine, times: [], food: 'any', days: 5 })).toBe('Only when needed. 5 days')
    expect(escape(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;')
    const page = prescriptionPage({
      diagnosis: '<script>alert(1)</script>', medicines: [medicine], tests: ['Blood <i>'], advice: 'Rest\nWater', followUpDays: 7, followUpOn: '2027-01-04', number: 'H1',
      visitAt: '2026-12-28T05:00:00.000Z', writtenAt: '2026-12-28T06:00:00.000Z', changedAt: '2026-12-28T06:00:00.000Z', patient: { name: 'Ravi', age: 30, gender: 'male' },
      doctor: { name: 'Asha Rao', qualification: 'MBBS', council: 'MP', registrationNumber: 'MP-1' }, place: { name: 'Clinic', addressLine: '1 Road', phone: '9000000001' },
    })
    expect(page).not.toMatch(/<script|<i>|Paracetamol <b>/)
    expect(page).toContain('Rest<br>Water')
    expect(page).toContain('4 January 2027')
  })
})

describe('chat consultation', () => {
  const times = { startAt: new Date(at(10)), endAt: new Date(at(11)) }
  it('is open for writing around the time of the consultation only', () => {
    const can = (hour: number, status = 'confirmed') => canWriteChat(status, times, new Date(at(hour)))
    expect([can(9), can(10), can(11), can(12)]).toEqual([false, true, true, false])
    expect(can(10, 'completed')).toBe(false)
  })
  it('stays readable for the customer, and for the clinic seven days', () => {
    const later = (days: number) => new Date(at(11) + days * 24 * HOUR)
    expect(canReadChat('clinic', 'completed', times.endAt, later(6))).toBe(true)
    expect(canReadChat('clinic', 'completed', times.endAt, later(7))).toBe(false)
    expect(canReadChat('clinic', 'cancelled', times.endAt, times.endAt)).toBe(false)
    expect(canReadChat('customer', 'completed', times.endAt, later(400))).toBe(true)
  })
  it('is booked only with consent, and an empty message is refused', () => {
    const id = '0190a0a0-0000-7000-8000-000000000001'
    const chat = { mode: 'chat', doctorId: id, startAt: '2026-12-28T05:00:00Z', payBy: 'online', expectedFeePaise: 100, patient: { name: 'Ravi', age: 30, phone: '9000000001' } }
    expect(bookSchema.safeParse(chat).success).toBe(false)
    expect(bookSchema.safeParse({ ...chat, consent: 'yes' }).success).toBe(true)
    expect(chatInputSchema.safeParse({ id, text: '  ' }).success).toBe(false)
  })
})

describe('ambulances', () => {
  it('needs a phone and the number of the vehicle', () => {
    const one = { kind: 'basic', phone: '9000000003', registrationNumber: 'MP09 AB 1234', isDayAndNight: true, radiusKm: 10 }
    expect(ambulanceInputSchema.safeParse(one).success).toBe(true)
    expect(ambulanceInputSchema.safeParse({ ...one, phone: '' }).success).toBe(false)
    expect(ambulanceInputSchema.safeParse({ ...one, registrationNumber: '' }).success).toBe(false)
  })
})

describe('the first page of the app', () => {
  it('is complete before an admin has written it', () => {
    const home = healthcareHomeSchema.parse({})
    expect(home.sections.map(({ id }) => id)).toEqual([...homeSections])
    expect(home.services.map(({ id }) => id)).toEqual([...services])
    expect(home.specialties.map(({ id }) => id)).toEqual([...specialties])
  })

  it('has no wide banner until an admin uploads one, also for a page that was saved before', () => {
    expect(healthcareHomeSchema.parse({ title: 'Healthcare', picture: '' })).toMatchObject({ banner: '', bannerHasWords: true, greeting: '' })
    const saved = { banner: '/files/public/healthcare/home/a.jpg', bannerHasWords: false, greeting: 'Namaste' }
    expect(healthcareHomeSchema.parse(saved)).toMatchObject(saved)
    expect(healthcareHomeSchema.safeParse({ banner: 'http://example.com/a.jpg' }).success).toBe(false)
  })

  it('keeps the order of the admin and adds what the list does not name', () => {
    const { services: list } = healthcareHomeSchema.parse({ services: [{ id: 'checkup', name: 'Tests', isShown: false }] })
    expect(list[0]).toEqual({ id: 'checkup', name: 'Tests', note: '', image: '', isShown: false })
    expect(list).toHaveLength(services.length)
    expect(healthcareHomeSchema.parse({ services: list }).services).toEqual(list)
    expect(healthcareHomeSchema.safeParse({ services: [list[0], list[0]] }).success).toBe(false)
  })

  it('has banners that open something that exists', () => {
    const id = '0198a000-0000-7000-8000-000000000001'
    const opens = (linkType: string, linkValue = '') => healthcareBannersSchema.safeParse([{ id, image: '/files/public/healthcare/a.jpg', linkType, linkValue }]).success
    expect(opens('none')).toBe(true)
    expect(opens('service', 'checkup')).toBe(true)
    expect(opens('service', 'heart')).toBe(false)
    expect(opens('specialty', 'heart')).toBe(true)
    expect(opens('doctor', id)).toBe(true)
    expect(opens('doctor', 'heart')).toBe(false)
  })
})

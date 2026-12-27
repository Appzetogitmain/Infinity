import { describe, expect, it } from 'vitest'
import type { WeekHours } from '@contracts/booking'
import { addDays, afterOpenMinutes, dateOf, openOn, overlap, startOfDate } from './hours'
import { findStarts, placeVisit, spansOf, type Bookable, type Step, type Work } from './slots'

const MINUTE = 60_000
/** A Monday. */
const date = '2026-12-28'
const at = (time: string, on = date) => startOfDate(on) + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3))) * MINUTE
const span = (from: string, to: string) => ({ start: at(from), end: at(to) })
const work = (change: Partial<Work> = {}): Work => ({ minutes: 60, gapMinutes: 0, finishMinutes: 0, cleanupMinutes: 0, isGapFree: false, ...change })
const free = (id: string, busy: Bookable['busy'] = []): Bookable => ({ id, open: [span('10:00', '18:00')], busy })
const step = (change: Partial<Step> = {}): Step => ({ work: work(), people: [free('asha')], places: [free('chair')], ...change })

describe('opening hours', () => {
  const week: WeekHours = { Monday: [{ open: '14:00', close: '18:00' }, { open: '10:00', close: '13:00' }] }

  it('uses Indian dates', () => {
    expect(dateOf(Date.parse('2026-12-27T18:29:59Z'))).toBe('2026-12-27')
    expect(dateOf(Date.parse('2026-12-27T18:30:00Z'))).toBe('2026-12-28')
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('sorts the times of a day and is closed on a missing one', () => {
    expect(openOn(date, week)).toEqual([span('10:00', '13:00'), span('14:00', '18:00')])
    expect(openOn('2026-12-29', week)).toEqual([])
  })

  it('lets a special date replace the week', () => {
    expect(openOn(date, week, [{ date, slots: [], reason: 'Holiday' }])).toEqual([])
    expect(openOn(date, week, [{ date, slots: [{ open: '11:00', close: '12:00' }], reason: '' }])).toEqual([span('11:00', '12:00')])
  })

  it('keeps only the time two people share', () => {
    expect(overlap([span('10:00', '13:00')], [span('12:00', '15:00')])).toEqual([span('12:00', '13:00')])
    expect(overlap([span('10:00', '12:00')], [span('12:00', '15:00')])).toEqual([])
  })

  it('counts only working minutes', () => {
    expect(afterOpenMinutes(at('10:00'), 30, week)).toBe(at('10:30'))
    expect(afterOpenMinutes(at('12:50'), 30, week)).toBe(at('14:20'))
    expect(afterOpenMinutes(at('17:50'), 30, week)).toBe(at('10:20', '2027-01-04'))
    expect(afterOpenMinutes(at('10:00'), 30, {})).toBeNull()
  })
})

describe('placing a visit', () => {
  it('puts the steps one after the other, with the cleaning between them', () => {
    const placed = placeVisit([step({ work: work({ cleanupMinutes: 10 }) }), step()], at('10:00'))
    expect(placed?.map(({ start, end }) => [start, end])).toEqual([
      [at('10:00'), at('11:00')],
      [at('11:10'), at('12:10')],
    ])
  })

  it('does not fit when the person or the only chair is taken', () => {
    const busy = [span('10:30', '11:00')]
    expect(placeVisit([step({ people: [free('asha', busy)] })], at('10:00'))).toBeNull()
    expect(placeVisit([step({ places: [free('chair', busy)] })], at('10:00'))).toBeNull()
    expect(placeVisit([step({ people: [free('asha', busy), free('ravi')] })], at('10:00'))?.[0]?.personId).toBe('ravi')
  })

  it('allows a visit that starts when another ends', () => {
    expect(placeVisit([step({ people: [free('asha', [span('10:00', '11:00')])] })], at('11:00'))).not.toBeNull()
  })

  it('must end before closing time, with the cleaning', () => {
    expect(placeVisit([step()], at('17:00'))).not.toBeNull()
    expect(placeVisit([step({ work: work({ cleanupMinutes: 5 }) })], at('17:00'))).toBeNull()
  })

  it('frees the person, but not the chair, while colour works in', () => {
    const colour = work({ minutes: 30, gapMinutes: 60, finishMinutes: 30, isGapFree: true })
    const spans = spansOf(colour, at('10:00'))
    expect(spans.personBusy).toEqual([span('10:00', '10:30'), span('11:30', '12:00')])
    expect(spans.placeBusy).toEqual([span('10:00', '12:00')])
    expect(spansOf({ ...colour, isGapFree: false }, at('10:00')).personBusy).toEqual([span('10:00', '12:00')])
  })

  it('goes on with the same person when that is possible', () => {
    const both = [free('asha'), free('ravi')]
    const placed = placeVisit([step({ people: [free('ravi')] }), step({ people: both })], at('10:00'))
    expect(placed?.map(({ personId }) => personId)).toEqual(['ravi', 'ravi'])
  })

  it('lists every start, but not the past', () => {
    const open = [span('10:00', '18:00')]
    const starts = findStarts([step()], open, 30, at('16:10')).map(({ start }) => start)
    expect(starts).toEqual([at('16:30'), at('17:00')])
  })
})

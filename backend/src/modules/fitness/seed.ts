import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { activitiesSchema, activityIds, facilities } from '@contracts/fitness'
import { db } from '@/config/database'
import { saveFile } from '@/core/media/files'
import { saveAppSettings } from '@/core/settings/app-settings'
import { ACTIVITIES, listActivities } from './activities.service'
import { DAY, MINUTE, addDays, dayIn } from './rules'

/**
 * Adds sample gyms, plans and two weeks of classes in Indore, all owned by the Vendor test phone.
 *
 *   node scripts/with-db.mjs tsx src/modules/fitness/seed.ts
 *
 * Safe to run again: it adds the classes of new days, and never changes or deletes what is there.
 * It also keeps the pictures of the activities (`images`) in this server's storage: run it once on every server.
 * It makes no bookings, memberships or payments. The photos are links to Unsplash, whose licence allows this use.
 */
const TEST_PARTNER = '9999900003'
const DAYS = 14

/** The same key always gives the same id. */
function idOf(key: string) {
  const hex = createHash('sha256').update(`fitness-sample:${key}`).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}
const photo = (id: string) => `https://images.unsplash.com/photo-${id}?w=900&q=70&fm=jpg&fit=crop`

type Plan = { name: string; months: number; pricePaise: number; joiningFeePaise?: number; freezeDays?: number; includesClasses?: boolean; refundUnused?: boolean }
type Details = { minAge?: number; maxAge?: number; coaches?: number; learnersPerCoach?: number; safety?: string; onlineUrl?: string }
type Class = {
  name: string; category: string; time: string; trainerName: string; pricePaise: number; capacity: number; level?: string; entry?: string; note?: string
  details?: Details
  /** The keys of the trainer and the court or pool it takes. */
  uses?: string[]
}
type Resource = {
  key: string; kind: 'space' | 'trainer'; name: string; about?: string; image?: string; skills: string[]; capacity?: number; pricePaise: number
  peakPricePaise?: number; peakFrom?: string; peakTo?: string; gapMinutes?: number; openTime: string; closeTime: string
  parent?: string; certificate?: string; childSafe?: boolean; isPending?: boolean
}
type Venue = {
  key: string; name: string; venueType: string; about: string; addressLine: string; area: string; pincode: string; latitude: number; longitude: number
  image: string; facilities: (typeof facilities)[number][]; openTime: string; closeTime: string; dayPassPaise: number; isPending?: boolean
  plans: Plan[]; classes: Class[]; resources?: Resource[]
}

const venues: Venue[] = [
  {
    key: 'iron-house', name: 'Iron House Gym (Sample)', venueType: 'gym', about: 'Free weights, cardio and trainers on the floor all day.',
    addressLine: 'Scheme 54, near the main square', area: 'Vijay Nagar', pincode: '452010', latitude: 22.7533, longitude: 75.8937,
    image: photo('1534438327276-14e5300c3a48'), facilities: ['Cardio', 'Weights', 'Personal lockers', 'Showers', 'Parking'],
    openTime: '05:30', closeTime: '22:30', dayPassPaise: 19_900,
    plans: [
      { name: 'Monthly', months: 1, pricePaise: 149_900, joiningFeePaise: 50_000 },
      { name: 'Quarterly', months: 3, pricePaise: 399_900, joiningFeePaise: 50_000, freezeDays: 10, includesClasses: true },
      { name: 'Yearly', months: 12, pricePaise: 1_199_900, freezeDays: 45, includesClasses: true, refundUnused: true },
    ],
    classes: [
      { name: 'CrossFit Introduction', category: 'crossfit', time: '18:00', trainerName: 'Rohan Verma', pricePaise: 0, capacity: 12, level: 'beginner', entry: 'introduction' },
      { name: 'CrossFit Strength', category: 'crossfit', time: '19:15', trainerName: 'Rohan Verma', pricePaise: 34_900, capacity: 12, level: 'intermediate', entry: 'after_introduction' },
    ],
    resources: [
      {
        key: 'arjun', kind: 'trainer', name: 'Arjun Mehta', about: 'Strength and fat loss, eight years of coaching.', image: photo('1571019613454-1cb2f99b2d8b'),
        skills: ['Strength', 'Weight loss', 'Muscle gain'], pricePaise: 79_900, gapMinutes: 15, openTime: '07:00', closeTime: '12:00', certificate: 'Sample certificate 1001',
      },
      {
        key: 'sana', kind: 'trainer', name: 'Sana Khan', about: 'Waits for approval, to try the admin page.', skills: ['Cardio', 'Mobility'], pricePaise: 69_900,
        openTime: '16:00', closeTime: '20:00', certificate: 'Sample certificate 1002', isPending: true,
      },
    ],
  },
  {
    key: 'fit-republic', name: 'Fit Republic (Sample)', venueType: 'gym', about: 'A bright gym with new machines and aerobics every morning.',
    addressLine: 'Opposite the garden, AB Road', area: 'Palasia', pincode: '452001', latitude: 22.7244, longitude: 75.8839,
    image: photo('1540497077202-7c8a3999166f'), facilities: ['Cardio', 'Weights', 'Air conditioning', 'Steam', 'Drinking water'],
    openTime: '06:00', closeTime: '22:00', dayPassPaise: 24_900,
    plans: [
      { name: 'Monthly', months: 1, pricePaise: 179_900 },
      { name: 'Half year', months: 6, pricePaise: 799_900, freezeDays: 20, includesClasses: true },
    ],
    classes: [{ name: 'Morning Aerobics', category: 'aerobics', time: '07:00', trainerName: 'Kavita Rao', pricePaise: 19_900, capacity: 20 }],
  },
  {
    key: 'prana', name: 'Prana Yoga Studio (Sample)', venueType: 'yoga', about: 'Small yoga classes for every level, morning and evening.',
    addressLine: 'First floor, near the stadium', area: 'New Palasia', pincode: '452001', latitude: 22.7281, longitude: 75.8807,
    image: photo('1544367567-0f2fcb009e0b'), facilities: ['Showers', 'Drinking water', 'Women only hours'],
    openTime: '06:00', closeTime: '20:30', dayPassPaise: 0,
    plans: [
      { name: 'Yoga monthly', months: 1, pricePaise: 199_900, freezeDays: 5, includesClasses: true },
      { name: 'Yoga quarterly', months: 3, pricePaise: 499_900, freezeDays: 15, includesClasses: true, refundUnused: true },
    ],
    classes: [
      { name: 'Sunrise Yoga', category: 'yoga', time: '06:30', trainerName: 'Meera Joshi', pricePaise: 0, capacity: 15, level: 'beginner', note: 'Free trial class. Bring a mat and water.' },
      {
        name: 'Online Yoga Live', category: 'yoga', time: '20:00', trainerName: 'Meera Joshi', pricePaise: 0, capacity: 20, note: 'Join from the booking. Keep a mat ready.',
        details: { onlineUrl: 'https://meet.jit.si/InfinitySampleYogaClass' },
      },
      { name: 'Evening Hatha Yoga', category: 'yoga', time: '18:30', trainerName: 'Meera Joshi', pricePaise: 24_900, capacity: 15, note: 'Eat nothing heavy for two hours before.' },
    ],
  },
  {
    key: 'beat-street', name: 'Beat Street Dance Fitness (Sample)', venueType: 'dance', about: 'High energy Zumba with a big wooden floor.',
    addressLine: 'Above the food street', area: 'Bhawarkua', pincode: '452014', latitude: 22.6926, longitude: 75.8676,
    image: photo('1524594152303-9fd13543fe6e'), facilities: ['Air conditioning', 'Drinking water', 'Parking'],
    openTime: '07:00', closeTime: '21:30', dayPassPaise: 0,
    plans: [{ name: 'Zumba monthly', months: 1, pricePaise: 169_900, freezeDays: 5, includesClasses: true }],
    classes: [
      { name: 'Zumba Party', category: 'zumba', time: '19:00', trainerName: 'Neha Jain', pricePaise: 24_900, capacity: 25 },
      // One place, so the waitlist can be tried.
      { name: 'Zumba Private Batch', category: 'zumba', time: '20:15', trainerName: 'Neha Jain', pricePaise: 0, capacity: 1 },
    ],
  },
  {
    key: 'core-studio', name: 'Core Pilates Studio (Sample)', venueType: 'studio', about: 'Mat Pilates in small groups.',
    addressLine: 'Second floor, main road', area: 'Sapna Sangeeta', pincode: '452001', latitude: 22.7006, longitude: 75.8687,
    image: photo('1518611012118-696072aa579a'), facilities: ['Air conditioning', 'Personal lockers', 'Showers'],
    openTime: '07:00', closeTime: '20:00', dayPassPaise: 0,
    plans: [{ name: 'Pilates monthly', months: 1, pricePaise: 299_900, freezeDays: 7, includesClasses: true }],
    classes: [{ name: 'Mat Pilates', category: 'pilates', time: '08:00', trainerName: 'Anita Desai', pricePaise: 39_900, capacity: 10 }],
  },
  {
    key: 'ace-arena', name: 'Ace Sports Arena (Sample)', venueType: 'sports', about: 'Indoor badminton courts and a football turf that can be split in two.',
    addressLine: 'Behind the bus depot', area: 'Scheme 78', pincode: '452010', latitude: 22.7571, longitude: 75.8794,
    image: photo('1626224583764-f87db24ac4ea'), facilities: ['Parking', 'Showers', 'Drinking water'], openTime: '06:00', closeTime: '23:00', dayPassPaise: 0,
    plans: [{ name: 'Badminton batch, monthly', months: 1, pricePaise: 249_900, freezeDays: 5, includesClasses: true }],
    classes: [
      {
        name: 'Junior Badminton', category: 'badminton', time: '17:00', trainerName: 'Kabir Nair', pricePaise: 29_900, capacity: 8, level: 'beginner', uses: ['kabir', 'court-2'],
        details: { minAge: 8, maxAge: 15, coaches: 1, learnersPerCoach: 8 }, note: 'Bring sports shoes with clean soles.',
      },
      {
        name: 'Football Academy U-14', category: 'football', time: '16:00', trainerName: 'Kabir Nair', pricePaise: 34_900, capacity: 14, uses: ['kabir', 'turf'],
        details: { minAge: 8, maxAge: 14, coaches: 1, learnersPerCoach: 14 },
      },
      { name: 'Cricket Nets for Adults', category: 'cricket', time: '07:00', trainerName: 'Kabir Nair', pricePaise: 39_900, capacity: 10, uses: ['kabir', 'turf-b'] },
    ],
    resources: [
      ...['Court 1', 'Court 2'].map((name, i): Resource => ({
        key: `court-${i + 1}`, kind: 'space', name: `Badminton ${name}`, about: 'Wooden floor, rackets on request.', image: photo('1626224583764-f87db24ac4ea'), skills: ['Badminton'], capacity: 4,
        pricePaise: 35_000, peakPricePaise: 50_000, peakFrom: '18:00', peakTo: '22:00', openTime: '06:00', closeTime: '23:00',
      })),
      { key: 'turf', kind: 'space', name: 'Football Turf, full', image: photo('1529900748604-07564a03e7a6'), skills: ['Football', 'Cricket'], capacity: 22, pricePaise: 180_000, peakPricePaise: 240_000, peakFrom: '18:00', peakTo: '22:00', gapMinutes: 10, openTime: '06:00', closeTime: '23:00' },
      ...['A', 'B'].map((half): Resource => ({
        key: `turf-${half.toLowerCase()}`, parent: 'turf', kind: 'space', name: `Football Turf, half ${half}`, image: photo('1529900748604-07564a03e7a6'), skills: ['Football', 'Cricket'], capacity: 12,
        pricePaise: 100_000, peakPricePaise: 130_000, peakFrom: '18:00', peakTo: '22:00', gapMinutes: 10, openTime: '06:00', closeTime: '23:00',
      })),
      { key: 'kabir', kind: 'trainer', name: 'Kabir Nair', about: 'Badminton and football for children and adults.', skills: ['Badminton', 'Football', 'Cricket'], pricePaise: 59_900, gapMinutes: 0, openTime: '09:00', closeTime: '13:00', certificate: 'Sample certificate 1003', childSafe: true },
    ],
  },
  {
    key: 'blue-lane', name: 'Blue Lane Swimming (Sample)', venueType: 'pool', about: 'A 25 metre pool with a lifeguard at all times.',
    addressLine: 'Near the lake road', area: 'Khajrana', pincode: '452016', latitude: 22.7316, longitude: 75.9077,
    image: photo('1530549387789-4c1017266635'), facilities: ['Swimming pool', 'Showers', 'Personal lockers', 'Women only hours'], openTime: '06:00', closeTime: '20:00', dayPassPaise: 29_900,
    plans: [{ name: 'Swimming monthly', months: 1, pricePaise: 299_900, freezeDays: 7, includesClasses: true }],
    classes: [
      {
        name: 'Kids Learn to Swim', category: 'swimming', time: '16:30', trainerName: 'Devika Iyer', pricePaise: 34_900, capacity: 6, level: 'beginner', uses: ['devika', 'pool'],
        details: { minAge: 6, maxAge: 12, coaches: 1, learnersPerCoach: 6, safety: 'A lifeguard is at the pool during every class.' }, note: 'Bring a swimming cap and goggles.',
      },
      {
        name: 'Adult Swimming', category: 'swimming', time: '07:00', trainerName: 'Devika Iyer', pricePaise: 39_900, capacity: 8, uses: ['devika', 'pool'],
        details: { coaches: 1, learnersPerCoach: 8, safety: 'A lifeguard is at the pool during every class.' },
      },
    ],
    resources: [
      { key: 'pool', kind: 'space', name: 'Training lane', about: 'One lane for an hour.', image: photo('1530549387789-4c1017266635'), skills: ['Swimming'], capacity: 4, pricePaise: 60_000, openTime: '08:00', closeTime: '16:00' },
      { key: 'devika', kind: 'trainer', name: 'Devika Iyer', about: 'Swimming for beginners of every age.', skills: ['Swimming'], pricePaise: 89_900, openTime: '10:00', closeTime: '14:00', certificate: 'Sample certificate 1004', childSafe: true },
    ],
  },
  {
    key: 'steel-works', name: 'Steel Works Gym (Sample)', venueType: 'gym', about: 'Waits for approval, to try the admin page.',
    addressLine: 'Near the ring road', area: 'Rajendra Nagar', pincode: '452012', latitude: 22.6759, longitude: 75.8279,
    image: photo('1571902943202-507ec2618e8f'), facilities: ['Weights', 'Cardio'], openTime: '06:00', closeTime: '22:00', dayPassPaise: 14_900,
    isPending: true, plans: [{ name: 'Monthly', months: 1, pricePaise: 99_900 }], classes: [],
  },
]

async function seed() {
  const owner = await db.account.upsert({
    where: { phone_role: { phone: TEST_PARTNER, role: 'partner' } }, create: { phone: TEST_PARTNER, role: 'partner' }, update: {},
  })
  const today = dayIn(new Date())
  const classes = venues.flatMap(({ key, classes }) =>
    classes.flatMap(({ time, details, uses = [], ...one }) =>
      Array.from({ length: DAYS }, (_, i) => addDays(today, i)).flatMap((day) => {
        const startsAt = new Date(`${day}T${time}:00+05:30`)
        if (startsAt.getTime() <= Date.now() || startsAt.getTime() > Date.now() + DAYS * DAY) return []
        const id = idOf(`${key}:class:${one.name}:${day}`)
        const at = { startsAt, endsAt: new Date(startsAt.getTime() + 60 * MINUTE) }
        return [{ row: { ...one, ...at, id, venueId: idOf(key) }, details: details && { ...details, sessionId: id }, uses: uses.map((use) => ({ ...at, sessionId: id, resourceId: idOf(`${key}:resource:${use}`) })) }]
      })
    )
  )
  const resources = venues.flatMap(({ key, resources = [] }) =>
    // A whole court goes in before its halves.
    [...resources].sort((one, other) => Number(!!one.parent) - Number(!!other.parent)).map(({ key: own, parent, isPending = false, ...one }) => ({
      ...one, id: idOf(`${key}:resource:${own}`), venueId: idOf(key), parentId: parent ? idOf(`${key}:resource:${parent}`) : null,
      days: [0, 1, 2, 3, 4, 5, 6], approvalStatus: isPending ? 'pending' : 'approved',
    }))
  )
  const before = new Set((await db.fitnessSession.findMany({ where: { id: { in: classes.map(({ row }) => row.id) } }, select: { id: true } })).map(({ id }) => id))
  // Only for new classes: what a partner changed in an old one stays.
  const fresh = classes.filter(({ row }) => !before.has(row.id))
  const added = await db.$transaction([
    db.fitnessVenue.createMany({
      skipDuplicates: true,
      data: venues.map(({ key, isPending = false, name, venueType, about, addressLine, area, pincode, latitude, longitude, image, facilities: has, openTime, closeTime, dayPassPaise }) => ({
        name, venueType, about, addressLine, area, pincode, latitude, longitude, image, facilities: has, openTime, closeTime, dayPassPaise, id: idOf(key), ownerId: owner.id, ownerName: 'Test Partner', phone: TEST_PARTNER, city: 'Indore', state: 'Madhya Pradesh',
        commissionBps: 1_000, isActive: !isPending, approvalStatus: isPending ? 'pending' : 'approved',
      })),
    }),
    db.fitnessPlan.createMany({
      skipDuplicates: true,
      data: venues.flatMap(({ key, plans }) => plans.map((plan) => ({ ...plan, id: idOf(`${key}:plan:${plan.name}`), venueId: idOf(key) }))),
    }),
    db.fitnessResource.createMany({ skipDuplicates: true, data: resources }),
    db.fitnessSession.createMany({ skipDuplicates: true, data: fresh.map(({ row }) => row) }),
    db.fitnessSessionDetails.createMany({ skipDuplicates: true, data: fresh.flatMap(({ details }) => details ?? []) }),
    db.fitnessResourceUse.createMany({ skipDuplicates: true, data: fresh.flatMap(({ uses }) => uses) }),
  ])
  console.log(`Added ${added[0].count} venues, ${added[1].count} plans, ${added[2].count} courts and trainers and ${added[3].count} classes`)
}

/** Nobody: the sample data is not the work of one admin. */
const NOBODY = '00000000-0000-0000-0000-000000000000'

const pictures = { image: '', banner: '-banner', photo: '-photo' } as const

/** The files are always kept, because each server has its own storage. A picture an admin chose is never replaced. */
async function seedActivities() {
  const keep = async (name: string) => saveFile('fitness/activities', await readFile(new URL(`images/${name}.webp`, import.meta.url)), '.webp')
  let added = 0
  const list = []
  const before = await listActivities()
  for (const one of before) {
    const next = { ...one }
    for (const [key, ending] of Object.entries(pictures) as [keyof typeof pictures, string][]) {
      const path = await keep(`${one.id}${ending}`)
      if (next[key]) continue
      next[key] = path
      added++
    }
    list.push(next)
  }
  // With new activities among them, all stand in the usual order again.
  if (list.length > before.filter(({ image }) => image).length) list.sort((a, b) => activityIds.indexOf(a.id) - activityIds.indexOf(b.id))
  if (added) await saveAppSettings({ [ACTIVITIES]: JSON.stringify(activitiesSchema.parse(list)) }, NOBODY)
  console.log(`Added ${added} pictures of activities`)
}

await seed().then(seedActivities).finally(() => db.$disconnect())

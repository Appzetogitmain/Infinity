import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { facilities } from '@contracts/fitness'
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
type Class = { name: string; category: string; time: string; trainerName: string; pricePaise: number; capacity: number; level?: string; entry?: string; note?: string }
type Venue = {
  key: string; name: string; venueType: string; about: string; addressLine: string; area: string; pincode: string; latitude: number; longitude: number
  image: string; facilities: (typeof facilities)[number][]; openTime: string; closeTime: string; dayPassPaise: number; isPending?: boolean
  plans: Plan[]; classes: Class[]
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
    db.fitnessSession.createMany({
      skipDuplicates: true,
      data: venues.flatMap(({ key, classes }) =>
        classes.flatMap(({ time, ...one }) =>
          Array.from({ length: DAYS }, (_, i) => addDays(today, i)).flatMap((day) => {
            const startsAt = new Date(`${day}T${time}:00+05:30`)
            if (startsAt.getTime() <= Date.now() || startsAt.getTime() > Date.now() + DAYS * DAY) return []
            return [{ ...one, id: idOf(`${key}:class:${one.name}:${day}`), venueId: idOf(key), startsAt, endsAt: new Date(startsAt.getTime() + 60 * MINUTE) }]
          })
        )
      ),
    }),
  ])
  console.log(`Added ${added[0].count} venues, ${added[1].count} plans and ${added[2].count} classes`)
}

/** Nobody: the sample data is not the work of one admin. */
const NOBODY = '00000000-0000-0000-0000-000000000000'

const pictures = { image: '', banner: '-banner', photo: '-photo' } as const

/** The files are always kept, because each server has its own storage. A picture an admin chose is never replaced. */
async function seedActivities() {
  const keep = async (name: string) => saveFile('fitness/activities', await readFile(new URL(`images/${name}.webp`, import.meta.url)), '.webp')
  let added = 0
  const list = []
  for (const one of await listActivities()) {
    const next = { ...one }
    for (const [key, ending] of Object.entries(pictures) as [keyof typeof pictures, string][]) {
      const path = await keep(`${one.id}${ending}`)
      if (next[key]) continue
      next[key] = path
      added++
    }
    list.push(next)
  }
  if (added) await saveAppSettings({ [ACTIVITIES]: JSON.stringify(list) }, NOBODY)
  console.log(`Added ${added} pictures of activities`)
}

await seed().then(seedActivities).finally(() => db.$disconnect())

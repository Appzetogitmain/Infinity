import { randomUUID } from 'node:crypto'
import { beautyBannersSchema, chairInputSchema, courseInputSchema, planInputSchema, productInputSchema, salonInputSchema, serviceInputSchema, staffInputSchema } from '@contracts/beauty'
import { weekdays } from '@contracts/booking'
import type { z } from 'zod'
import { db } from '../config/database'
import { addDays, dateOf } from '../core/booking/hours'
import { createService, register, saveChair, saveStaff } from '../modules/beauty/salons.service'
import { saveCourse, savePlan, saveProduct } from '../modules/beauty/shop.service'

/**
 * Adds three demo salons for trying Beauty: node scripts/with-db.mjs tsx src/scripts/seed-beauty.ts
 * They belong to the test phone of the Vendor app and have "(Demo)" in the name. Safe to run again: a salon that is there is left alone.
 */
const OWNER_PHONE = '9999900003'
const today = dateOf(new Date())
const hours = Object.fromEntries(weekdays.map((day) => [day, [{ open: '10:00', close: '20:00' }]]))

type Service = Omit<z.input<typeof serviceInputSchema>, 'options'> & { prices: [label: string, rupees: number, minutes: number][] }
type Demo = {
  salon: Omit<z.input<typeof salonInputSchema>, 'ownerName' | 'phone' | 'city' | 'state' | 'hours'>
  home?: { travelPaise: number; homeRadiusKm: number; travelMinutes: number }
  isClinic?: boolean
  places: z.input<typeof chairInputSchema>[]
  services: Service[]
  /** `does` has the names of the services. Without it: all of them. */
  staff: (Omit<z.input<typeof staffInputSchema>, 'serviceIds'> & { does?: string[] })[]
  /** Visits as [service, how many], of the first price. */
  plans: (Omit<z.input<typeof planInputSchema>, 'sessions'> & { visits: [service: string, count: number][] })[]
  products: z.input<typeof productInputSchema>[]
  courses?: z.input<typeof courseInputSchema>[]
}
const note = 'Demo salon for testing. Not a real business.'

const demos: Demo[] = [
  {
    salon: {
      name: 'Rose Beauty Lounge (Demo)', description: `${note} Hair, makeup, bridal and nails for women, also at home.`,
      addressLine: 'Demo Shop 1, Scheme 54', area: 'Vijay Nagar', pincode: '452010', location: { latitude: 22.7533, longitude: 75.8937 }, serves: 'women',
    },
    home: { travelPaise: 15_000, homeRadiusKm: 15, travelMinutes: 30 },
    places: [{ name: 'Chair 1' }, { name: 'Chair 2' }, { name: 'Room 1', kind: 'room' }],
    services: [
      { category: 'hair', name: 'Haircut', isAtHome: true, prices: [['Short hair', 400, 45], ['Long hair', 600, 60]], addons: [{ id: 'wash', label: 'Hair wash', pricePaise: 15_000, minutes: 15 }], levelExtraPaise: { senior: 10_000, expert: 20_000 } },
      { category: 'hair', name: 'Global hair colour', prices: [['Short hair', 2_500, 60], ['Long hair', 4_000, 75]], gapMinutes: 30, finishMinutes: 30, isGapFree: true, needsPatchTest: true, products: ['Ammonia colour'] },
      { category: 'hair_treatment', name: 'Keratin smoothing', prices: [['Up to shoulder', 3_500, 120], ['Long hair', 5_500, 180]] },
      { category: 'skin', name: 'Fruit facial', isAtHome: true, prices: [['Normal', 900, 60]], products: ['Fruit cream', 'Aloe gel'] },
      { category: 'makeup', name: 'Party makeup', isAtHome: true, prices: [['Basic', 1_800, 60], ['HD', 3_000, 90]] },
      { category: 'bridal', name: 'Bridal makeup', isAtHome: true, prices: [['HD bridal', 12_000, 150], ['Airbrush bridal', 18_000, 180]], advanceBps: 3_000, freeCancelDays: 15 },
      { category: 'nails', name: 'Gel manicure', prices: [['Classic', 800, 45], ['With nail art', 1_200, 60]], repairDays: 7 },
    ],
    staff: [
      { name: 'Asha (Demo)', gender: 'female', level: 'expert', about: 'Bridal and party makeup' },
      { name: 'Neha (Demo)', gender: 'female', level: 'senior', does: ['Haircut', 'Global hair colour', 'Keratin smoothing', 'Fruit facial'] },
      { name: 'Pooja (Demo)', gender: 'female', does: ['Haircut', 'Fruit facial', 'Gel manicure'] },
    ],
    plans: [
      { kind: 'package', name: 'Facial package, 5 visits', pricePaise: 380_000, validDays: 180, visits: [['Fruit facial', 5]] },
      { kind: 'membership', name: 'Rose membership', description: 'Six haircuts and a lower price on everything else.', pricePaise: 200_000, validDays: 365, discountBps: 1_000, visits: [['Haircut', 6]] },
    ],
    products: [
      { name: 'Colour care shampoo', description: 'Mild shampoo for coloured hair. Keeps the colour fresh for longer. Use two or three times a week.', brand: 'Demo Care', size: '200 ml', pricePaise: 45_000, stock: 20 },
      { name: 'Hair serum', description: 'A light serum for dry and frizzy hair. Two drops on damp hair are enough.', brand: 'Demo Care', size: '50 ml', pricePaise: 35_000, stock: 15 },
      { name: 'Nail polish', description: 'Glossy finish that dries in a minute. Two coats give the full colour.', brand: 'Demo Care', size: '9 ml', pricePaise: 19_900, stock: 30 },
    ],
    courses: [
      { name: 'Makeup basics', description: 'Base, eyes and a full party look.', startDate: addDays(today, 21), endDate: addDays(today, 35), timing: 'Monday to Friday, 11 am to 1 pm', certificate: 'Certificate of the salon', seats: 10, pricePaise: 800_000, freeCancelDays: 7 },
    ],
  },
  {
    salon: {
      name: 'Royal Gents Salon (Demo)', description: `${note} Haircut, beard and grooming for men.`,
      addressLine: 'Demo Shop 2, AB Road', area: 'Palasia', pincode: '452001', location: { latitude: 22.7244, longitude: 75.8839 }, serves: 'men',
    },
    places: [{ name: 'Chair 1' }, { name: 'Chair 2' }],
    services: [
      { category: 'hair', name: 'Haircut', prices: [['Classic', 200, 30], ['Styling cut', 350, 45]] },
      { category: 'grooming', name: 'Beard styling', prices: [['Trim', 120, 20], ['Shave and shape', 200, 30]], safetyCheck: 'blade' },
      { category: 'grooming', name: 'Groom package', prices: [['Haircut, beard and clean-up', 2_500, 90]], advanceBps: 2_000, freeCancelDays: 3 },
      { category: 'hair_treatment', name: 'Anti-dandruff hair spa', prices: [['Normal', 700, 45]] },
      { category: 'skin', name: 'Face clean-up', prices: [['Normal', 500, 30]] },
    ],
    staff: [{ name: 'Ravi (Demo)', gender: 'male', level: 'senior' }, { name: 'Imran (Demo)', gender: 'male', does: ['Haircut', 'Beard styling', 'Face clean-up'] }],
    plans: [{ kind: 'package', name: 'Haircut package, 6 visits', pricePaise: 100_000, validDays: 180, visits: [['Haircut', 6]] }],
    products: [
      { name: 'Beard oil', description: 'Softens the beard and the skin below it. Rub in a few drops after a bath.', brand: 'Demo Care', size: '30 ml', pricePaise: 29_900, stock: 25 },
      { name: 'Hair wax', description: 'Strong hold with a natural look. Washes out with water.', brand: 'Demo Care', size: '75 g', pricePaise: 24_900, stock: 0 },
    ],
  },
  {
    salon: {
      name: 'Glow Spa and Laser (Demo)', description: `${note} Spa, skin care and laser for everyone.`,
      addressLine: 'Demo Shop 3, Sapna Sangeeta Road', area: 'Snehnagar', pincode: '452001', location: { latitude: 22.7006, longitude: 75.8686 }, serves: 'all',
    },
    isClinic: true,
    places: [{ name: 'Room 1', kind: 'room' }, { name: 'Room 2', kind: 'room' }],
    services: [
      { category: 'spa', name: 'Full body massage', prices: [['60 minutes', 1_800, 60], ['90 minutes', 2_500, 90]], cleanupMinutes: 15 },
      { category: 'spa', name: 'Head and shoulder massage', prices: [['30 minutes', 700, 30]], cleanupMinutes: 10 },
      { category: 'skin', name: 'Hydrating facial', prices: [['Normal', 1_500, 60]], products: ['Aloe gel'] },
      { category: 'laser', name: 'Laser hair removal', prices: [['Underarms', 1_500, 30], ['Full arms', 3_000, 45], ['Full legs', 5_000, 60]] },
    ],
    staff: [
      { name: 'Tara (Demo)', gender: 'female', level: 'expert', qualification: 'Demo laser certificate' },
      { name: 'Kiran (Demo)', gender: 'male', level: 'senior', does: ['Full body massage', 'Head and shoulder massage', 'Hydrating facial'] },
    ],
    plans: [
      { kind: 'package', name: 'Spa package, 4 visits', pricePaise: 600_000, validDays: 120, visits: [['Full body massage', 4]] },
      { kind: 'package', name: 'Hair removal package, 6 visits', pricePaise: 750_000, validDays: 365, visits: [['Laser hair removal', 6]] },
    ],
    products: [{ name: 'Aloe gel', description: 'Cooling gel for face and body, also after waxing. Light and not sticky.', brand: 'Demo Care', size: '100 ml', pricePaise: 22_000, stock: 40 }],
  },
]

/** Free photos of Unsplash, as links, so every copy of the site can show them. The first list is for the salon, the rest go by name. */
const pictures: Record<string, { salon: string[]; [name: string]: string | string[] }> = {
  'Rose Beauty Lounge (Demo)': {
    salon: ['1560066984-138dadb4c035', '1562322140-8baeececf3df', '1607779097040-26e80aa78e66'],
    'Haircut': '1562322140-8baeececf3df',
    'Global hair colour': '1522337360788-8b13dee7a37e',
    'Keratin smoothing': '1595476108010-b4d1f102b1b1',
    'Fruit facial': '1570172619644-dfd03ed5d881',
    'Party makeup': '1487412947147-5cebf100ffc2',
    'Bridal makeup': '1583939003579-730e3918a45a',
    'Gel manicure': '1519014816548-bf5fe059798b',
    'Facial package, 5 visits': '1570172619644-dfd03ed5d881',
    'Rose membership': '1560066984-138dadb4c035',
    'Colour care shampoo': '1540555700478-4be289fbecef',
    'Hair serum': '1522337360788-8b13dee7a37e',
    'Nail polish': '1607779097040-26e80aa78e66',
    'Makeup basics': '1487412947147-5cebf100ffc2',
  },
  'Royal Gents Salon (Demo)': {
    salon: ['1585747860715-2ba37e788b70', '1503951914875-452162b0f3f1'],
    'Haircut': '1599351431202-1e0f0137899a',
    'Beard styling': '1503951914875-452162b0f3f1',
    'Groom package': '1585747860715-2ba37e788b70',
    'Anti-dandruff hair spa': '1595476108010-b4d1f102b1b1',
    'Face clean-up': '1616394584738-fc6e612e71b9',
    'Haircut package, 6 visits': '1599351431202-1e0f0137899a',
    'Beard oil': '1621605815971-fbc98d665033',
    'Hair wax': '1621605815971-fbc98d665033',
  },
  'Glow Spa and Laser (Demo)': {
    salon: ['1540555700478-4be289fbecef', '1600334089648-b0d9d3028eb2', '1629909613654-28e377c37b09'],
    'Full body massage': '1544161515-4ab6ce6db874',
    'Head and shoulder massage': '1600334089648-b0d9d3028eb2',
    'Hydrating facial': '1616394584738-fc6e612e71b9',
    'Laser hair removal': '1629909613654-28e377c37b09',
    'Spa package, 4 visits': '1544161515-4ab6ce6db874',
    'Hair removal package, 6 visits': '1629909613654-28e377c37b09',
    'Aloe gel': '1540555700478-4be289fbecef',
  },
}
const linkOf = (photo: string) => `https://images.unsplash.com/photo-${photo}?w=900&h=600&fit=crop&fm=jpg&q=70`

/** Gives a demo salon its photos. What the vendor uploaded since then stays. */
async function addPictures(salonId: string, salonName: string) {
  const { salon = [], ...named } = pictures[salonName] ?? {}
  await db.beautySalon.updateMany({ where: { id: salonId, photos: { isEmpty: true } }, data: { photos: salon.map(linkOf) } })
  for (const [name, photo] of Object.entries(named)) {
    const change = { where: { salonId, name, image: '' }, data: { image: linkOf(String(photo)) } }
    await db.beautyService.updateMany(change)
    await db.beautyPlan.updateMany(change)
    await db.beautyProduct.updateMany(change)
    await db.beautyCourse.updateMany(change)
  }
}

const owner = await db.account.upsert({
  where: { phone_role: { phone: OWNER_PHONE, role: 'partner' } }, create: { phone: OWNER_PHONE, role: 'partner', name: 'Test Vendor' }, update: {},
})
const idOf = (ids: Map<string, string>, name: string) => {
  const id = ids.get(name)
  if (!id) throw new Error(`There is no service "${name}".`)
  return id
}

for (const { salon, home, isClinic, places, services, staff, plans, products, courses = [] } of demos) {
  const old = await db.beautySalon.findFirst({ where: { ownerId: owner.id, name: salon.name } })
  if (old) {
    if (old.status !== 'approved') throw new Error(`${salon.name} was only added in part. Remove it first.`)
    await addPictures(old.id, salon.name)
    // Only where nobody has written something yet.
    for (const { name, description = '' } of products) await db.beautyProduct.updateMany({ where: { salonId: old.id, name, description: '' }, data: { description } })
    console.log(`${salon.name} is there already`)
    continue
  }
  // Checked first, so a mistake in the list leaves no half salon.
  const input = salonInputSchema.parse({ ...salon, ownerName: 'Test Vendor', phone: OWNER_PHONE, city: 'Indore', state: 'Madhya Pradesh', hours })
  const serviceInputs = services.map(({ prices, ...service }, sortOrder) =>
    serviceInputSchema.parse({ forWhom: salon.serves, ...service, sortOrder, options: prices.map(([label, rupees, minutes], i) => ({ id: `p${i + 1}`, label, pricePaise: rupees * 100, minutes })) })
  )
  const { id } = await register(owner.id, input)
  await db.beautySalon.update({
    where: { id },
    data: {
      ...(home ? { offersHome: true, ...home } : {}),
      ...(isClinic
        ? {
            clinic: { licenceNumber: 'DEMO-0000', licenceUntil: addDays(today, 365), practitioner: 'Demo Practitioner', qualification: 'Demo', registrationNumber: 'DEMO-0000', document: '' },
            clinicUntil: new Date(addDays(today, 365)), clinicStatus: 'approved',
          }
        : {}),
    },
  })
  for (const place of places) await saveChair(id, chairInputSchema.parse(place))
  const ids = new Map<string, string>()
  for (const service of serviceInputs) ids.set(service.name, (await createService(id, service)).id)
  for (const { does = [...ids.keys()], ...person } of staff) {
    await saveStaff(id, staffInputSchema.parse({ ...person, serviceIds: does.map((name) => idOf(ids, name)) }))
  }
  for (const { visits, ...plan } of plans) {
    await savePlan(id, planInputSchema.parse({ ...plan, sessions: visits.map(([name, count]) => ({ serviceId: idOf(ids, name), optionId: 'p1', count })) }))
  }
  for (const product of products) await saveProduct(id, productInputSchema.parse(product))
  for (const course of courses) await saveCourse(id, courseInputSchema.parse(course))
  await addPictures(id, salon.name)
  // Shown to customers only now, when everything is in it.
  await db.beautySalon.update({ where: { id }, data: { status: 'approved' } })
  console.log(`Added ${salon.name}`)
}
// One banner to look at. What an admin saved stays.
await db.beautySetting.createMany({
  data: [
    {
      key: 'banners',
      updatedBy: owner.id,
      value: beautyBannersSchema.parse([
        { id: randomUUID(), image: linkOf('1540555700478-4be289fbecef'), badge: 'Relax', title: 'Time for yourself', subtitle: 'Massage and spa near you', buttonText: 'Book Now', linkType: 'category', linkValue: 'spa' },
      ]),
    },
  ],
  skipDuplicates: true,
})
await db.$disconnect()

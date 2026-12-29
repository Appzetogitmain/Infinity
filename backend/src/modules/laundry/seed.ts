import { readFile } from 'node:fs/promises'
import { saveRateSchema, savePlanSchema, saveServicesSchema, saveShopSchema, type SaveShop } from '@contracts/laundry/partner'
import type { ServiceId, Unit } from '@contracts/laundry'
import type { z } from 'zod'
import { db } from '@/config/database'
import { saveFile } from '@/core/media/files'
import * as shops from './shops.service'

/**
 * Adds three sample laundry shops in Indore, all owned by the Vendor test phone:
 *
 *   node scripts/with-db.mjs tsx src/modules/laundry/seed.ts
 *
 * Together they offer all 16 services. The prices are the examples of the SOP and of no real shop. Safe to run again: a shop
 * that is there is left alone. It makes no orders, plans of customers or payments. Remove or stop them before real customers
 * use Laundry. Each server keeps its own copy of the photos. For the live site, upload them there first and give the paths they got:
 *
 *   LAUNDRY_PHOTOS=freshwash.jpg=/files/public/...,royal.jpg=/files/public/... node scripts/with-db.mjs tsx src/modules/laundry/seed.ts
 */
const TEST_PARTNER = '9999900003'
const photos = new Map((process.env.LAUNDRY_PHOTOS ?? '').split(',').filter(Boolean).map((one) => one.split('=') as [string, string]))

type Price = [service: ServiceId, name: string, unit: Unit, rupees: number, more?: { group?: string; expressRupees?: number; minimum?: number }]
type Sample = {
  /** In `images`. */
  photo: string
  shop: Omit<z.input<typeof saveShopSchema>, 'ownerName' | 'phone' | 'city' | 'state' | 'photos'>
  services: [service: ServiceId, hours: number, places?: ('shop' | 'home')[]][]
  prices: Price[]
  plans?: z.input<typeof savePlanSchema>[]
}
const usual = { closeTime: '20:00', openTime: '08:00', pickupBy: 'infinity', returnBy: 'infinity', takesCash: true, takesSelfDrop: true, pickupPaise: 3000, returnPaise: 3000, radiusKm: 12, ordersPerWindow: 6 } as const satisfies Partial<SaveShop>
const note = 'Sample shop for testing. Not a real business.'

const samples: Sample[] = [
  {
    photo: 'freshwash.jpg',
    shop: {
      ...usual, name: 'FreshWash Laundry (Sample)', about: `${note} Everyday washing and ironing by weight, with monthly plans.`, addressLine: 'Shop 4, Scheme 54', area: 'Vijay Nagar', pincode: '452010', location: { latitude: 22.7533, longitude: 75.8937 },
      freeFromPaise: 80_000, expressBps: 5000, expressHours: 12, isEco: true, preferences: [{ id: 'separate_colours', pricePaise: 0 }, { id: 'cold_wash', pricePaise: 0 }, { id: 'fragrance_free', pricePaise: 1000 }, { id: 'stain_treatment', pricePaise: 3000 }, { id: 'fold', pricePaise: 0 }, { id: 'hanger', pricePaise: 2000 }],
      damagePolicy: 'We do it again free of charge. For something lost or damaged, our team decides with the photos of the inspection.',
    },
    services: [['pickup_delivery', 48, []], ['wash_fold', 48], ['steam_ironing', 24], ['dry_cleaning', 48], ['subscription', 48, []]],
    prices: [
      ['wash_fold', 'Wash and fold', 'kg', 79, { expressRupees: 179 }], ['wash_fold', 'Wash and iron', 'kg', 99], ['wash_fold', 'Laundry bag, up to 6 kg', 'bag', 449], ['steam_ironing', 'Ironing by weight', 'kg', 59], ['steam_ironing', 'Shirt', 'piece', 12, { group: 'men' }], ['steam_ironing', 'T-shirt', 'piece', 10], ['steam_ironing', 'Jeans', 'piece', 15],
      ['steam_ironing', 'Saree', 'piece', 40, { group: 'ethnic' }], ['steam_ironing', 'Bedsheet', 'piece', 25, { group: 'bedding' }], ['dry_cleaning', 'Shirt', 'piece', 80, { group: 'men' }], ['dry_cleaning', 'Blazer', 'piece', 250, { group: 'men' }], ['dry_cleaning', 'Saree', 'piece', 180, { group: 'ethnic' }],
      ['dry_cleaning', 'Suit', 'piece', 350, { group: 'men' }], ['dry_cleaning', 'Blanket', 'piece', 299, { group: 'winter' }],
    ],
    plans: [
      { name: 'Basic', about: 'For one person', pricePaise: 99_900, days: 30, grams: 15_000, pieces: 0, pickups: 4, extraKgPaise: 7500, maxPauseDays: 7, isActive: true }, { name: 'Standard', about: 'For two people', pricePaise: 179_900, days: 30, grams: 30_000, pieces: 10, pickups: 8, extraKgPaise: 6500, maxPauseDays: 10, isActive: true },
      { name: 'Family', about: 'For a family', pricePaise: 299_900, days: 30, grams: 50_000, pieces: 25, pickups: 12, extraKgPaise: 6000, maxPauseDays: 14, isActive: true },
    ],
  },
  {
    photo: 'royal.jpg',
    shop: {
      ...usual, name: 'Royal Care Studio (Sample)', about: `${note} Dry cleaning, wedding wear, shoes and bags, each piece with its own tag.`, addressLine: '12 Palasia Square', area: 'New Palasia', pincode: '452001', location: { latitude: 22.7244, longitude: 75.8839 }, minimumPaise: 20_000,
      preferences: [{ id: 'gentle_wash', pricePaise: 0 }, { id: 'hanger', pricePaise: 0 }, { id: 'separate_packing', pricePaise: 2500 }], damagePolicy: 'Every piece is photographed before the work. Our team decides with these photos.',
    },
    services: [['dry_cleaning', 72], ['premium_care', 96], ['wedding_dress', 120], ['shoe_cleaning', 72], ['bag_cleaning', 72], ['curtain_cleaning', 96], ['carpet_cleaning', 96, ['home', 'shop']]],
    prices: [
      ['dry_cleaning', 'Blazer', 'piece', 250, { group: 'men' }], ['dry_cleaning', 'Lehenga', 'piece', 699, { group: 'ethnic' }], ['dry_cleaning', 'Saree', 'piece', 180, { group: 'ethnic' }], ['premium_care', 'Premium wash', 'kg', 149, { group: 'premium' }], ['premium_care', 'Leather jacket', 'quote', 0, { group: 'premium' }],
      ['wedding_dress', 'Wedding lehenga', 'quote', 0, { group: 'ethnic' }], ['wedding_dress', 'Sherwani', 'quote', 0, { group: 'ethnic' }], ['shoe_cleaning', 'Sneakers', 'pair', 249, { group: 'footwear' }], ['shoe_cleaning', 'Leather shoes', 'pair', 299, { group: 'footwear' }], ['bag_cleaning', 'Handbag', 'piece', 399, { group: 'accessories' }],
      ['bag_cleaning', 'Backpack', 'piece', 299, { group: 'accessories' }], ['curtain_cleaning', 'Curtain', 'panel', 99, { group: 'household' }], ['curtain_cleaning', 'Curtain by area', 'sqft', 25, { group: 'household' }], ['carpet_cleaning', 'Carpet', 'sqft', 12, { group: 'household' }],
    ],
  },
  {
    photo: 'stitch.jpg',
    shop: {
      ...usual, name: 'Stitch and Home (Sample)', about: `${note} Tailoring and alterations, and professionals who come to your home.`, addressLine: '7 Sapna Sangeeta Road', area: 'Snehnagar', pincode: '452001', location: { latitude: 22.7047, longitude: 75.8653 }, pickupPaise: 5000, ordersPerWindow: 3,
      damagePolicy: 'Corrections of the agreed work are free. A new design has a new price.',
    },
    services: [['alterations', 72], ['tailoring', 168], ['sofa_cleaning', 24, ['home']], ['home_organisation', 24, ['home']], ['concierge', 24, ['home']]],
    prices: [
      ['alterations', 'Trouser length', 'piece', 80, { group: 'men' }], ['alterations', 'Blouse fitting', 'piece', 150, { group: 'women' }], ['alterations', 'Zip', 'piece', 120], ['tailoring', 'Shirt', 'piece', 550, { group: 'men' }], ['tailoring', 'Made to measure', 'quote', 0], ['sofa_cleaning', 'Sofa', 'seat', 299, { group: 'household' }],
      ['home_organisation', 'Organising', 'hour', 399, { minimum: 2000 }], ['concierge', 'Errand', 'hour', 249],
    ],
  },
]

async function seed() {
  const owner = await db.account.upsert({ where: { phone_role: { phone: TEST_PARTNER, role: 'partner' } }, create: { phone: TEST_PARTNER, role: 'partner', name: 'Test Partner' }, update: {} })
  for (const { photo: file, shop, services, prices, plans = [] } of samples) {
    if (await db.laundryShop.count({ where: { name: shop.name } })) {
      console.log(`${shop.name} is there already`)
      continue
    }
    const photo = photos.get(file) ?? (await saveFile('laundry/shops', await readFile(new URL(`images/${file}`, import.meta.url)), '.jpg'))
    const { id } = await shops.create(owner.id, saveShopSchema.parse({ ...shop, ownerName: 'Test Partner', phone: TEST_PARTNER, city: 'Indore', state: 'Madhya Pradesh', photos: [photo] }))
    await shops.saveServices(id, owner.id, 'owner', saveServicesSchema.parse({ services: services.map(([service, hours, places = ['shop']]) => ({ service, hours, places })) }))
    for (const [service, name, unit, rupees, { expressRupees = 0, group = 'any', minimum = 0 } = {}] of prices) {
      await shops.saveRate(id, null, saveRateSchema.parse({ service, name, unit, group, minimum, pricePaise: rupees * 100, expressPaise: expressRupees * 100 }))
    }
    for (const plan of plans) await shops.savePlan(id, null, savePlanSchema.parse(plan))
    // Nobody has to approve a sample.
    await db.laundryService.updateMany({ where: { shopId: id }, data: { approvalStatus: 'approved' } })
    await db.laundryShop.update({ where: { id }, data: { approvalStatus: 'approved', isActive: true, requestedAt: new Date() } })
    console.log(`Added ${shop.name}: ${services.length} services, ${prices.length} prices, ${plans.length} plans`)
  }
}

await seed().finally(() => db.$disconnect())

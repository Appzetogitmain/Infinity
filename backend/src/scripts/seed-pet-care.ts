import type { z } from 'zod'
import type { Species, Work } from '@contracts/pet-care'
import { petCareSettingsSchema } from '@contracts/pet-care/admin'
import { coverSchema } from '@contracts/pet-care/insurance'
import { farmServiceInputSchema } from '@contracts/pet-care/livestock'
import { packOfferInputSchema } from '@contracts/pet-care/packs'
import { hoursSchema, providerInputSchema, serviceInputSchema } from '@contracts/pet-care/partner'
import { portfolioInputSchema, shootPackageInputSchema } from '@contracts/pet-care/photography'
import { batchInputSchema, offerInputSchema, productInputSchema, shopTermsSchema } from '@contracts/pet-care/shop'
import { sittingServiceInputSchema } from '@contracts/pet-care/sitting'
import { spaceInputSchema } from '@contracts/pet-care/stays'
import { vehicleInputSchema } from '@contracts/pet-care/transport'
import { db } from '../config/database'
import { addDays, dateOf, today } from '../modules/pet-care/days'
import { sendPage } from '../modules/pet-care/insurance.service'
import { saveService as saveFarmService } from '../modules/pet-care/livestock.service'
import { saveOffer as savePack } from '../modules/pet-care/packs.service'
import { addToPortfolio, savePackage } from '../modules/pet-care/photography.catalog'
import { saveHours, saveService } from '../modules/pet-care/services.service'
import { addBatch, saveOffer, saveTerms } from '../modules/pet-care/shop.offers'
import { suggest } from '../modules/pet-care/shop.products'
import { saveService as saveSitting } from '../modules/pet-care/sitting.offers'
import { saveSpace } from '../modules/pet-care/spaces.service'
import { saveVehicle } from '../modules/pet-care/transport.vehicles'

/**
 * Adds demo partners around Indore for trying Pet Care: node scripts/with-db.mjs tsx src/scripts/seed-pet-care.ts
 * They belong to the test phone of the Vendor app and have "(Demo)" in the name. Safe to run again: a finished partner is left alone, and one that was cut off is finished.
 * None has an emergency phone, so nobody in need calls a clinic that is not real.
 */
const OWNER_PHONE = '9999900003'
const note = 'Demo business for testing. Not real.'
const linkOf = (photo: string) => `https://images.unsplash.com/photo-${photo}?w=900&h=600&fit=crop&fm=jpg&q=70`
const pictures = {
  vet: linkOf('1612531386530-97286d97c2d2'), vetCat: linkOf('1628009368231-7bb7cfcb0def'), checkCat: linkOf('1596272875729-ed2ff7d6d9c5'), bath: linkOf('1516734212186-a967f81ad0d7'),
  walk: linkOf('1548199973-03cce0bbc87b'), beagle: linkOf('1543466835-00a7907e9de1'), retriever: linkOf('1552053831-71594a27632d'), beach: linkOf('1530281700549-e82e7bf110d6'),
  collie: linkOf('1587300003388-59208cc962cb'), puppy: linkOf('1541599540903-216a46ca1dc0'), garden: linkOf('1576201836106-db1758fd1c97'), pug: linkOf('1517849845537-4d257902454a'),
  terrier: linkOf('1561037404-61cd46aa615b'), hoodie: linkOf('1583337130417-3346a1be7dee'), cat: linkOf('1514888286974-6c03e2ca1dba'), ginger: linkOf('1573865526739-10659fec78a5'),
  tabby: linkOf('1495360010541-f48722b34f7d'), friends: linkOf('1450778869180-41d0601e046e'), home: linkOf('1601758003122-53c40e686a19'), family: linkOf('1601758124510-52d02ddb7cbd'),
  rabbit: linkOf('1585110396000-c9ffd4e4b308'), cows: linkOf('1500595046743-cd271d694d30'), bowl: linkOf('1589924691995-400dc9ecc119'),
  treats: linkOf('1568640347023-a616a30bc3bd'), bone: linkOf('1535294435445-d7249524ef2e'), scratch: linkOf('1545249390-6bdfa286032f'),
}
const areas = {
  vijay: ['Vijay Nagar', '452010', 22.7533, 75.8937], palasia: ['Palasia', '452001', 22.7244, 75.8839], bhawar: ['Bhawarkua', '452001', 22.6926, 75.8676], rajwada: ['Rajwada', '452002', 22.7186, 75.8553],
  annapurna: ['Annapurna', '452009', 22.6967, 75.8347], sudama: ['Sudama Nagar', '452009', 22.6995, 75.8258], khajrana: ['Khajrana', '452016', 22.7322, 75.9065], rau: ['Rau', '453331', 22.6384, 75.8102],
  nipania: ['Nipania', '452010', 22.7655, 75.9227], saket: ['Saket Nagar', '452018', 22.7271, 75.8976],
} satisfies Record<string, [string, string, number, number]>

const both: Species[] = ['dog', 'cat']
const small: Species[] = ['dog', 'cat', 'rabbit', 'guinea_pig', 'hamster', 'bird', 'other']
type Provider = Partial<z.input<typeof providerInputSchema>>
type Service = Omit<z.input<typeof serviceInputSchema>, 'prices'> & { rupees: number; minutes: number }
type Space = Omit<z.input<typeof spaceInputSchema>, 'species' | 'sizes'> & { packs?: [name: string, units: number, validDays: number, rupees: number][] }
type Extras = {
  services?: Service[]
  spaces?: Space[]
  sittings?: Omit<z.input<typeof sittingServiceInputSchema>, 'species'>[]
  vehicles?: z.input<typeof vehicleInputSchema>[]
  packages?: z.input<typeof shootPackageInputSchema>[]
  portfolio?: z.input<typeof portfolioInputSchema>[]
  farm?: z.input<typeof farmServiceInputSchema>[]
  cover?: z.input<typeof coverSchema>
  /** The price of this seller is this share of the usual price. */
  shop?: { terms: z.input<typeof shopTermsSchema>; share: number }
}
type Demo = [work: Work | Work[], name: string, owner: string, area: keyof typeof areas, image: keyof typeof pictures, about: string, details: Provider, extras: Extras]

const vetServices = (rupees: number, atHome: boolean): Service[] => {
  const places: ('center' | 'home')[] = atHome ? ['center', 'home'] : ['center']
  return [
    { type: 'checkup', name: 'General check-up', about: 'Weight, teeth, skin and heart.', places, rupees, minutes: 30 },
    { type: 'vaccination', name: 'Vaccination', about: 'Vaccine and entry in the health book.', places, rupees: rupees + 250, minutes: 20 },
    { type: 'treatment', name: 'Treatment visit', about: 'Examination and first treatment.', places: ['center'], rupees: rupees + 400, minutes: 45 },
    { type: 'follow_up', name: 'Follow-up', places: ['center'], rupees: Math.round(rupees / 2), minutes: 20 },
  ]
}
const groomServices = (rupees: number, places: ('center' | 'home' | 'van')[]): Service[] => [
  { type: 'bathing', name: 'Bath and blow-dry', about: 'Mild shampoo, drying and brushing.', places, rupees, minutes: 60 },
  { type: 'haircut', name: 'Full haircut', about: 'Bath, cut and styling.', places, needsVaccination: true, rupees: rupees * 2, minutes: 90 },
  { type: 'tick_care', name: 'Tick and flea bath', places, rupees: rupees + 300, minutes: 60 },
  { type: 'nail_care', name: 'Nail trim', places, isAddOn: true, rupees: 200, minutes: 15 },
]
const trainServices = (rupees: number): Service[] => [
  { type: 'assessment', name: 'First assessment', about: 'We meet your pet and talk about your goals.', places: ['center', 'home'], rupees: 500, minutes: 45 },
  { type: 'lesson', name: 'Training lesson', places: ['center', 'home'], rupees, minutes: 45 },
]
const licence = (code: string) => ({ registrationNumber: `DEMO-${code}`, registrationUntil: addDays(today(), 730) })
const vet = (code: string, vetName: string, more: Provider = {}): Provider => ({ ...licence(code), vetName, concerns: ['checkup', 'vaccination', 'skin', 'stomach', 'dental'], visitFeePaise: 15_000, ...more })
const visits = { homeRadiusKm: 20, homeFeePaise: 15_000 }
const stay = (name: string, rupees: number, count: number, kind: 'boarding' | 'daycare', packs: Space['packs'] = []): Space => ({
  kind, name, count, about: kind === 'boarding' ? 'Clean room, two walks and a daily update.' : 'Play, lunch and a nap.', pricePaise: rupees * 100, lateFeePaise: 10_000, opensAt: '08:00', closesAt: '20:00',
  photos: [pictures.garden], packs,
})
const sitter = (visit: number, night: number): Extras['sittings'] => [
  { kind: 'visit', name: 'Drop-in visit', about: 'Food, water and a walk.', maxPets: 3, minutes: 60, pricePaise: visit * 100, extraPetPaise: 10_000 },
  { kind: 'day', name: 'Day at your home', about: 'With your pet from morning to evening.', maxPets: 3, from: '09:00', to: '19:00', pricePaise: visit * 250, extraPetPaise: 15_000 },
  { kind: 'overnight', name: 'Night at your home', about: 'Dinner, night and breakfast.', maxPets: 3, from: '20:00', to: '08:00', pricePaise: night * 100, extraPetPaise: 20_000 },
]
const vehicle = (name: string, plate: string, crates: [number, number, number, number]) => ({
  name, plate, isClosedCabin: true, hasAc: true, hasAirFlow: true, crates: { small: crates[0], medium: crates[1], large: crates[2], giant: crates[3] },
})
const shoot = (name: string, style: 'portrait' | 'natural' | 'action' | 'festive', place: 'studio' | 'home' | 'outdoor', rupees: number) => ({
  name, style, place, about: 'Many breaks and treats. Edited photos are included.', meetingPoint: place === 'outdoor' ? 'Main gate of the city park' : '', minutes: 60, maxAnimals: 2, maxPeople: 3, photos: 8, deliveryDays: 5,
  pricePaise: rupees * 100, extraPhotoPaise: 15_000,
})
const cover = (limit: string): Extras['cover'] => ({
  covered: `Demo text. Accidents, illness and operations at a clinic, up to ${limit} a year.`, notCovered: 'Demo text. Illness from before the start, breeding and grooming.', waitingPeriods: 'Demo text. 15 days for illness, none for accidents.',
  species: both, supportPhone: OWNER_PHONE, claimsPhone: OWNER_PHONE, regulatorText: 'Demo text for testing. This is not a real insurance company and nothing is insured here.',
})
const farm = (rupees: number): Extras['farm'] => [
  { kind: 'health_visit', animals: ['cattle', 'buffalo', 'goat', 'sheep'], visitFeePaise: rupees * 100, perAnimalPaise: 2_000, travelPerKmPaise: 1_000, freeKm: 5, minutes: 60, about: 'Examination of the herd and first treatment.' },
  { kind: 'vaccination', animals: ['cattle', 'buffalo', 'goat', 'sheep', 'poultry'], visitFeePaise: rupees * 70, perAnimalPaise: 1_500, travelPerKmPaise: 1_000, freeKm: 5, minutes: 60, about: 'Vaccine and tag for each animal.' },
  { kind: 'breeding', animals: ['cattle', 'buffalo'], visitFeePaise: rupees * 120, travelPerKmPaise: 1_000, freeKm: 5, minutes: 45 },
  { kind: 'advice', animals: ['cattle', 'buffalo', 'goat', 'pig', 'poultry'], visitFeePaise: rupees * 50, travelPerKmPaise: 1_000, freeKm: 5, minutes: 45, about: 'Feed, shed and hygiene.' },
]

const demos: Demo[] = [
  ['veterinary', 'Happy Paws Clinic', 'Meera Joshi', 'vijay', 'vet', 'Check-ups, vaccines and small operations.', { ...vet('V101', 'Dr. Meera Joshi'), ...visits, capacity: 2 }, { services: vetServices(400, true) }],
  ['veterinary', 'Palasia Pet Hospital', 'Rohan Verma', 'palasia', 'vetCat', 'Pet hospital with a laboratory.', vet('V102', 'Dr. Rohan Verma', { species: small, concerns: ['checkup', 'injury', 'surgery', 'breathing', 'eyes_ears', 'stomach'], capacity: 3 }), { services: vetServices(600, false) }],
  ['veterinary', 'City Cat & Dog Clinic', 'Anil Sharma', 'rajwada', 'checkCat', 'Quiet clinic, good for shy cats.', vet('V103', 'Dr. Anil Sharma'), { services: vetServices(300, false) }],
  ['veterinary', 'Annapurna Vet Care', 'Kavita Patel', 'annapurna', 'vet', 'Family clinic with visits at home.', { ...vet('V104', 'Dr. Kavita Patel', { concerns: ['checkup', 'vaccination', 'skin', 'behaviour'] }), ...visits }, { services: vetServices(350, true) }],
  ['veterinary', 'Small Friends Vet', 'Farhan Ali', 'khajrana', 'rabbit', 'For rabbits, birds and other small animals too.', vet('V105', 'Dr. Farhan Ali', { species: small }), { services: vetServices(450, false) }],
  ['grooming', 'Fluffy Tails Salon', 'Neha Gupta', 'vijay', 'bath', 'Bath, haircut and nail care.', { capacity: 2 }, { services: groomServices(600, ['center']) }],
  ['grooming', 'Pet Spa on Wheels', 'Arjun Das', 'saket', 'hoodie', 'Our van comes to your door.', visits, { services: groomServices(800, ['home', 'van']) }],
  ['grooming', 'Shiny Coat Studio', 'Pooja Rao', 'bhawar', 'retriever', 'Long coats are our favourite.', { capacity: 2 }, { services: groomServices(500, ['center']) }],
  ['grooming', 'Whiskers Grooming', 'Sana Khan', 'sudama', 'ginger', 'Calm grooming for cats and small dogs.', visits, { services: groomServices(550, ['center', 'home']) }],
  ['walking', 'Morning Walks Indore', 'Ravi Kumar', 'vijay', 'walk', 'Walks from early morning.', { species: ['dog'], homeRadiusKm: 15 }, {}],
  ['walking', 'Happy Leash', 'Simran Kaur', 'palasia', 'beagle', 'One dog at a time.', { species: ['dog'], homeRadiusKm: 15 }, {}],
  ['walking', 'Park Buddies', 'Deepak Jain', 'annapurna', 'beach', 'Long walks for active dogs.', { species: ['dog'], homeRadiusKm: 15 }, {}],
  [['boarding', 'daycare'], 'Green Garden Pet Stay', 'Leena Shah', 'nipania', 'garden', 'Big garden, small groups.', {}, { spaces: [stay('Garden room', 900, 6, 'boarding'), stay('Family suite', 1_500, 2, 'boarding'), stay('Full day in the garden', 500, 10, 'daycare', [['Five days', 5, 30, 2_300], ['Ten days', 10, 60, 4_300]])] }],
  ['boarding', 'Cosy Paws Boarding', 'Nikhil Mehta', 'rau', 'puppy', 'Home-like rooms away from the traffic.', { species: small }, { spaces: [stay('Standard room', 700, 8, 'boarding'), stay('Quiet room', 1_000, 3, 'boarding')] }],
  ['daycare', 'Wagging Tails Daycare', 'Isha Menon', 'saket', 'terrier', 'Play and rest while you work.', {}, { spaces: [stay('Play day', 450, 12, 'daycare', [['Week pack', 6, 30, 2_400], ['Month pack', 20, 60, 7_500]])] }],
  ['sitting', 'Lena at Home', 'Lena Dias', 'palasia', 'home', 'Ten years with dogs and shy cats.', { homeRadiusKm: 20 }, { sittings: sitter(350, 1_200) }],
  ['sitting', 'Kabir Pet Sitting', 'Kabir Rao', 'vijay', 'family', 'Calm evenings and long walks.', { homeRadiusKm: 20 }, { sittings: sitter(400, 1_400) }],
  ['sitting', 'Purrfect Company', 'Ananya Iyer', 'sudama', 'tabby', 'Cats feel best in their own home.', { homeRadiusKm: 20 }, { sittings: sitter(300, 1_000) }],
  ['training', 'Good Paws Training', 'Vikram Singh', 'bhawar', 'collie', 'Kind training, also for difficult dogs.', { ...visits, capacity: 3, takesAggressive: true }, { services: trainServices(800) }],
  ['training', 'Clever Puppy School', 'Tara Nair', 'nipania', 'puppy', 'First steps for puppies.', { ...visits, capacity: 4 }, { services: trainServices(600) }],
  ['transport', 'Pet Cab Indore', 'Suresh Patel', 'rajwada', 'friends', 'Closed cabin with cool air.', { homeRadiusKm: 30 }, { vehicles: [vehicle('Maruti Eeco', 'MP09ZZ0001', [2, 2, 2, 1]), vehicle('Mahindra Bolero', 'MP09ZZ0002', [1, 1, 1, 1])] }],
  ['transport', 'Safe Paws Travel', 'Farah Khan', 'vijay', 'pug', 'Also for longer trips.', { homeRadiusKm: 30 }, { vehicles: [vehicle('Tata Winger', 'MP09ZZ0003', [4, 3, 2, 1])] }],
  ['photography', 'Golden Hour Pets', 'Maya Kulkarni', 'palasia', 'retriever', 'Patient sessions with many breaks.', { homeRadiusKm: 20 }, {
    packages: [shoot('Classic portrait', 'portrait', 'studio', 2_500), shoot('Morning in the park', 'action', 'outdoor', 3_000), shoot('Quiet hour at home', 'natural', 'home', 3_500)],
    portfolio: [{ photo: pictures.pug, style: 'portrait', place: 'studio', words: 'In the studio' }, { photo: pictures.walk, style: 'action', place: 'outdoor', words: 'Running in the evening' }, { photo: pictures.ginger, style: 'natural', place: 'home', words: 'Asleep in the sun' }],
  }],
  ['photography', 'Paw Portraits', 'Aditya Bose', 'nipania', 'hoodie', 'Colourful studio and festive photos.', { homeRadiusKm: 20 }, {
    packages: [shoot('Studio mini', 'portrait', 'studio', 1_500), shoot('Festive family photo', 'festive', 'home', 4_000)],
    portfolio: [{ photo: pictures.hoodie, style: 'portrait', place: 'studio', words: 'New jacket' }, { photo: pictures.cat, style: 'portrait', place: 'studio', words: 'Always serious' }],
  }],
  ['shop', 'Happy Tails Store', 'Leela Nair', 'vijay', 'bowl', 'Food, toys and beds.', { species: small }, { shop: { terms: { deliveryPaise: 5_000, freeFromPaise: 150_000, deliveryDays: 3 }, share: 1 } }],
  ['shop', 'Pet Corner Indore', 'Sameer Dubey', 'bhawar', 'treats', 'Good prices and free delivery.', { species: small }, { shop: { terms: { deliveryPaise: 0, freeFromPaise: 0, deliveryDays: 5 }, share: 1.04 } }],
  ['shop', 'Paw Mart', 'Ritu Agrawal', 'annapurna', 'bone', 'Fast delivery in the city.', { species: small }, { shop: { terms: { deliveryPaise: 8_000, freeFromPaise: 100_000, deliveryDays: 1 }, share: 1.1 } }],
  ['livestock', 'Green Field Vets', 'Sunil Patel', 'rau', 'cows', 'Farm visits on every day of the week.', { ...licence('L201'), vetName: 'Dr. Sunil Patel', species: ['other'], homeRadiusKm: 60 }, { farm: farm(300) }],
  ['livestock', 'Herd Care Indore', 'Anita Yadav', 'nipania', 'cows', 'Dairy animals, goats and poultry.', { ...licence('L202'), vetName: 'Dr. Anita Yadav', species: ['other'], homeRadiusKm: 60 }, { farm: farm(400) }],
  ['insurance', 'Safe Paw Insurance', 'Mohan Rathi', 'palasia', 'friends', 'Sample insurance page.', licence('I301'), { cover: cover('₹50,000') }],
  ['insurance', 'Pet Shield Cover', 'Divya Kapoor', 'vijay', 'family', 'Sample insurance page.', licence('I302'), { cover: cover('₹1,00,000') }],
  ['adoption', 'New Home Animal Shelter', 'Asha Tiwari', 'khajrana', 'puppy', 'Dogs and cats looking for a family.', {}, {}],
]

type ProductInput = z.input<typeof productInputSchema>
type Product = Omit<ProductInput, 'brand' | 'variants'> & { variants: (ProductInput['variants'][number] & { rupees: number })[] }
const food = (name: string, grams: number, rupees: number) => ({ name, netGrams: grams, rupees })
const neck = (colour: string, rupees: number) => ['S', 'M', 'L'].map((size, i) => ({ name: `${colour}, ${size}`, colour, size, neckMm: { min: 250 + i * 100, max: 340 + i * 110 }, rupees }))
const collarGuide = 'Measure around the neck where the collar sits. Two fingers must fit under it.'
const products: Product[] = [
  { category: 'dry', name: 'Chicken and Rice', about: 'Complete dry food for grown dogs.', images: [pictures.bowl], species: ['dog'], stages: ['adult'], ingredients: 'Chicken meal, rice, maize, fish oil, minerals', allergens: ['chicken', 'corn', 'fish'], variants: [food('1 kg', 1_000, 420), food('3 kg', 3_000, 1_150), food('10 kg', 10_000, 3_400)] },
  { category: 'dry', name: 'Puppy Start', about: 'Small pieces for growing puppies.', images: [pictures.puppy], species: ['dog'], stages: ['young'], ingredients: 'Chicken meal, rice, egg powder, milk powder, minerals', allergens: ['chicken', 'egg', 'dairy'], variants: [food('1 kg', 1_000, 480), food('3 kg', 3_000, 1_320)] },
  { category: 'dry', name: 'Senior Gentle Lamb', about: 'Easy to chew, with less fat.', images: [pictures.retriever], species: ['dog'], stages: ['senior'], ingredients: 'Lamb meal, rice, oats, sunflower oil, minerals', allergens: ['lamb'], variants: [food('3 kg', 3_000, 1_450)] },
  { category: 'dry', name: 'Ocean Fish for Cats', about: 'Crunchy dry food for grown cats.', images: [pictures.ginger], species: ['cat'], stages: ['adult'], ingredients: 'Fish meal, rice, maize, taurine, minerals', allergens: ['fish', 'corn'], variants: [food('500 g', 500, 260), food('1.5 kg', 1_500, 720)] },
  { category: 'dry', name: 'Rabbit Pellets', about: 'With hay and carrot.', images: [pictures.rabbit], species: ['rabbit', 'guinea_pig'], ingredients: 'Timothy hay, oats, dried carrot, minerals', variants: [food('1 kg', 1_000, 340)] },
  { category: 'wet', name: 'Chicken in Gravy', about: 'Soft food in a pouch.', images: [pictures.tabby], species: ['cat'], ingredients: 'Chicken, water, vegetable gum, taurine', allergens: ['chicken'], variants: [food('Pack of 12', 960, 540)] },
  { category: 'wet', name: 'Lamb Stew', about: 'Soft food for dogs.', images: [pictures.beagle], species: ['dog'], ingredients: 'Lamb, water, carrot, peas, minerals', allergens: ['lamb'], variants: [food('Pack of 6', 2_400, 690)] },
  { category: 'treat', name: 'Little Bones', about: 'Small biscuits for training.', images: [pictures.treats], species: ['dog'], ingredients: 'Wheat flour, chicken, egg, honey', allergens: ['wheat', 'chicken', 'egg'], variants: [food('250 g', 250, 180), food('1 kg', 1_000, 620)] },
  { category: 'collar', name: 'City Collar', about: 'Soft inside, with a steel ring.', images: [pictures.terrier], species: ['dog'], material: 'Nylon', isWashable: true, sizeGuide: collarGuide, variants: [...neck('Red', 350), ...neck('Blue', 350)] },
  { category: 'collar', name: 'Night Walk Collar', about: 'Shines in the light of cars.', images: [pictures.beach], species: ['dog'], material: 'Nylon with reflecting thread', sizeGuide: collarGuide, variants: neck('Yellow', 490) },
  { category: 'toy', name: 'Rubber Bone', about: 'For chewing and throwing.', images: [pictures.bone], species: ['dog'], material: 'Natural rubber', chewStrength: 'strong', safetyNote: 'Take it away when pieces come off.', variants: [{ name: 'One size', rupees: 290 }] },
  { category: 'toy', name: 'Scratching Post', about: 'Saves your sofa.', images: [pictures.scratch], species: ['cat'], material: 'Wood and sisal rope', chewStrength: 'light', variants: [{ name: '50 cm', rupees: 950 }] },
  { category: 'bed', name: 'Cloud Bed', about: 'Raised edge. For flat floors.', images: [pictures.home], species: both, material: 'Cotton', isWashable: true, sizeGuide: 'Measure from the nose to the start of the tail.', variants: [{ name: 'Medium', size: 'M', lengthCm: { min: 30, max: 60 }, rupees: 1_300 }, { name: 'Large', size: 'L', lengthCm: { min: 61, max: 110 }, rupees: 1_900 }] },
]

const owner = await db.account.upsert({
  where: { phone_role: { phone: OWNER_PHONE, role: 'partner' } }, create: { phone: OWNER_PHONE, role: 'partner', name: 'Test Vendor' }, update: {},
})
const week = [0, 1, 2, 3, 4, 5, 6].flatMap((weekday) => (['center', 'home'] as const).map((kind) => ({ weekday, kind, from: '07:00', to: '21:00' })))

/** Puts the prices of one seller on every demo product, and adds the products the first time. */
async function fillShop(providerId: string, { terms, share }: NonNullable<Extras['shop']>) {
  await saveTerms(providerId, shopTermsSchema.parse(terms))
  for (const { variants, ...product } of products) {
    const input = productInputSchema.parse({ ...product, brand: 'Demo Brand', variants })
    const known = await db.petProduct.findFirst({ where: { name: input.name, brand: input.brand } })
    const { id } = known ?? (await suggest(providerId, input))
    if (known?.status !== 'approved') await db.petProduct.update({ where: { id }, data: { status: 'approved' } })
    const rows = await db.petProductVariant.findMany({ where: { productId: id } })
    const isFood = ['dry', 'wet', 'treat', 'prescription'].includes(product.category)
    for (const { name, rupees } of variants) {
      const variantId = rows.find((row) => row.name === name)?.id
      if (!variantId) continue
      const offer = await saveOffer(providerId, offerInputSchema.parse({ variantId, pricePaise: Math.round(rupees * share) * 100 }))
      if (!offer.batches.length) await addBatch(providerId, offer.id, batchInputSchema.parse({ code: 'DEMO-1', stock: 50, expiresOn: isFood ? addDays(today(), 300) : null }))
    }
  }
}

let added = 0
for (const [work, title, ownerName, area, image, about, details, extras] of demos) {
  const name = `${title} (Demo)`
  const old = await db.petProvider.findFirst({ where: { ownerId: owner.id, name } })
  // Cut off while it was added. One that the vendor changed later also waits, but was sent again: that one is for an admin.
  const isCutOff = old?.approvalStatus === 'pending' && Math.abs(old.requestedAt.getTime() - old.createdAt.getTime()) < 1_000
  if (old && !isCutOff) {
    console.log(`${name} is there already`)
    continue
  }
  const [areaName, pincode, latitude, longitude] = areas[area]
  // The partners of one area do not stand on one point of the map.
  const aside = (added % 5) * 0.002
  const { location, registrationUntil, ...input } = providerInputSchema.parse({
    works: [work].flat(), name, about: `${note} ${about}`, ownerName: `${ownerName} (Demo)`, phone: OWNER_PHONE, addressLine: `Demo address, ${areaName}`, area: areaName, city: 'Indore', state: 'Madhya Pradesh', pincode,
    location: { latitude: latitude + aside, longitude: longitude - aside }, image: pictures[image], photos: [pictures[image]], species: both, languages: ['Hindi', 'English'], ...details,
  })
  // Written directly and not with `register`, which allows ten businesses for one login. Hidden until everything is in it.
  const { id } = old ?? (await db.petProvider.create({
    data: { ...input, ...location, registrationUntil: dateOf(registrationUntil), ownerId: owner.id, approvalStatus: 'pending', isActive: false, commissionBps: 1_000 },
  }))
  const where = { providerId: id }
  await saveHours(id, hoursSchema.parse({ week, closedDays: [] }))
  for (const { rupees, minutes, ...service } of extras.services ?? []) {
    if (await db.petService.count({ where: { ...where, name: service.name } })) continue
    await saveService(id, null, serviceInputSchema.parse({ ...service, prices: input.species.map((species) => ({ species, size: 'any', pricePaise: rupees * 100, minutes })) }))
  }
  for (const { packs = [], ...space } of extras.spaces ?? []) {
    const saved = (await db.petSpace.findFirst({ where: { ...where, name: space.name } })) ?? await saveSpace(id, null, spaceInputSchema.parse({ ...space, species: input.species, sizes: ['small', 'medium', 'large', 'giant'] }))
    for (const [packName, units, validDays, rupees] of packs) if (!(await db.petPackOffer.count({ where: { ...where, name: packName } }))) await savePack(id, null, packOfferInputSchema.parse({ spaceId: saved.id, name: packName, units, validDays, pricePaise: rupees * 100 }))
  }
  for (const sitting of extras.sittings ?? []) if (!(await db.petSittingService.count({ where: { ...where, name: sitting.name } }))) await saveSitting(id, null, sittingServiceInputSchema.parse({ ...sitting, species: input.species }))
  for (const one of extras.vehicles ?? []) {
    const saved = (await db.petVehicle.findFirst({ where: { ...where, plate: one.plate } })) ?? await saveVehicle(id, null, vehicleInputSchema.parse(one))
    await db.petVehicle.update({ where: { id: saved.id }, data: { approvalStatus: 'approved' } })
  }
  for (const one of extras.packages ?? []) if (!(await db.petShootPackage.count({ where: { ...where, name: one.name } }))) await savePackage(id, null, shootPackageInputSchema.parse(one))
  for (const one of extras.portfolio ?? []) if (!(await db.petPortfolioPhoto.count({ where: { ...where, photo: one.photo } }))) await addToPortfolio(id, portfolioInputSchema.parse(one))
  for (const one of extras.farm ?? []) if (!(await db.petFarmService.count({ where: { ...where, kind: one.kind } }))) await saveFarmService(id, null, farmServiceInputSchema.parse(one))
  if (extras.cover) {
    const page = coverSchema.parse(extras.cover)
    await sendPage(id, page)
    await db.petInsurancePage.update({ where: { providerId: id }, data: { status: 'approved', approved: { ...page, name }, approvedAt: new Date() } })
  }
  if (extras.shop) await fillShop(id, extras.shop)
  // Shown to customers only now, when everything is in it.
  await db.petProvider.update({ where: { id }, data: { approvalStatus: 'approved', isActive: true } })
  added++
  console.log(`Added ${name}`)
}

// Prices of walks and trips, which come from the admin panel. What an admin saved stays.
const settings = petCareSettingsSchema.parse({
  commissionBps: 1_000, walkVisitFeePaise: 5_000,
  walkPrices: { 20: { pricePaise: 12_000, extraPetPaise: 5_000 }, 30: { pricePaise: 17_000, extraPetPaise: 6_000 }, 60: { pricePaise: 30_000, extraPetPaise: 10_000 } },
  transport: { basePaise: 10_000, perKmPaise: 2_000, cratePaise: 5_000, waitPaise: 3_000, freeWaitMinutes: 15, cancelFeePaise: 5_000 },
})
const { count } = await db.petSetting.createMany({ data: [{ key: 'default', value: settings, updatedBy: owner.id }], skipDuplicates: true })
console.log(`${added} of ${demos.length} partners added. Prices & Rules: ${count ? 'demo prices saved' : 'left as they are'}.`)
await db.$disconnect()

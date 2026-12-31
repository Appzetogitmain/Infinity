import { randomUUID } from 'node:crypto'
import { weekdays } from '@contracts/booking'
import { doctorInputSchema, healthcareBannersSchema, offerInputSchema, placeInputSchema } from '@contracts/healthcare'
import type { z } from 'zod'
import { db } from '../config/database'
import { saveOffer } from '../modules/healthcare/offers.service'
import { registerPlace, saveDoctor } from '../modules/healthcare/places.service'

/**
 * Adds three demo clinics for trying Healthcare: node scripts/with-db.mjs tsx src/scripts/seed-healthcare.ts
 * They belong to the test phone of the Vendor app and have "(Demo)" in every name. Safe to run again: a clinic that is
 * there is left alone. There is no demo ambulance: nobody may
 * call one by mistake. The doctors on the photos wear a mask or show no face, so no real person gets a made-up name.
 */
const OWNER_PHONE = '9999900003'
const note = 'Demo clinic for testing. Not a real one.'
const hours = Object.fromEntries(weekdays.map((day) => [day, [{ open: '09:00', close: '20:00' }]]))
const linkOf = (photo: string) => `https://images.unsplash.com/photo-${photo}?w=1200&h=550&fit=crop&fm=jpg&q=70`
const photos = { reception: linkOf('1519494026892-80bbd2d6fd0d'), stethoscope: linkOf('1505751172876-fa1923c5c528'), ward: linkOf('1538108149393-fbbd81895907') }
/** A square around one point of the photo. */
const portraitOf = (photo: string, x: number, y: number, zoom: number) => `https://images.unsplash.com/photo-${photo}?w=400&h=400&fit=crop&crop=focalpoint&fp-x=${x}&fp-y=${y}&fp-z=${zoom}&fm=jpg&q=80`
const portraits: Record<string, string> = {
  'Dr. Asha (Demo)': portraitOf('1638202993928-7267aad84c31', 0.5, 0.66, 1.15),
  'Dr. Kabir (Demo)': portraitOf('1582750433449-648ed127bb54', 0.5, 0.45, 1.1),
  'Dr. Meera (Demo)': portraitOf('1527613426441-4da17471b66d', 0.47, 0.38, 1.5),
  'Dr. Rohan (Demo)': portraitOf('1550831107-1553da8c8464', 0.48, 0.3, 1.1),
  'Dr. Sana (Demo)': portraitOf('1571772996211-2f02c9727629', 0.47, 0.32, 1.7),
  'Dr. Dev (Demo)': portraitOf('1532938911079-1b06ac7ceec7', 0.55, 0.5, 1),
  'Tara (Demo)': portraitOf('1638202993928-7267aad84c31', 0.5, 0.66, 1.15),
}
/** Over the page of the doctor: something that fits the specialty. */
const bannersOf: Record<string, string> = {
  'Dr. Asha (Demo)': linkOf('1584982751601-97dcc096659c'),
  'Dr. Kabir (Demo)': linkOf('1515488042361-ee00e0ddd4e4'),
  'Dr. Meera (Demo)': linkOf('1585421514738-01798e348b17'),
  'Dr. Rohan (Demo)': linkOf('1530497610245-94d3c16cda28'),
  'Dr. Sana (Demo)': linkOf('1551076805-e1869033e561'),
  'Dr. Dev (Demo)': linkOf('1629909613654-28e377c37b09'),
  'Tara (Demo)': linkOf('1544367567-0f2fcb009e0b'),
}

type Doctor = Pick<z.input<typeof doctorInputSchema>, 'name' | 'specialties' | 'qualification' | 'experienceYears'> & { rupees: number }
type Offer = Omit<z.input<typeof offerInputSchema>, 'pricePaise' | 'council' | 'registrationNumber'> & { rupees: number }
type Demo = {
  place: Pick<z.input<typeof placeInputSchema>, 'kind' | 'name' | 'addressLine' | 'area' | 'pincode' | 'location' | 'photos'>
  doctors: Doctor[]
  offers: Offer[]
}
const demos: Demo[] = [
  {
    place: { kind: 'clinic', name: 'City Family Clinic (Demo)', addressLine: 'Demo Shop 1, Scheme 54', area: 'Vijay Nagar', pincode: '452010', location: { latitude: 22.7533, longitude: 75.8937 }, photos: [photos.reception] },
    doctors: [
      { name: 'Dr. Asha (Demo)', specialties: ['general'], qualification: 'MBBS (Demo)', experienceYears: 12, rupees: 400 },
      { name: 'Dr. Kabir (Demo)', specialties: ['child'], qualification: 'MBBS, DCH (Demo)', experienceYears: 8, rupees: 500 },
    ],
    offers: [
      { kind: 'nurse', name: 'Nurse at home (Demo)', about: 'A visit of one hour.', rupees: 600, minutes: 60, travelMinutes: 30, radiusKm: 12, capacity: 2 },
      { kind: 'attendant', name: 'Attendant for a day (Demo)', about: 'Help with moving, eating and washing.', rupees: 1_200, minutes: 480, travelMinutes: 30, radiusKm: 12, capacity: 2 },
    ],
  },
  {
    place: { kind: 'hospital', name: 'Central Care Hospital (Demo)', addressLine: 'Demo Building 2, AB Road', area: 'Palasia', pincode: '452001', location: { latitude: 22.7244, longitude: 75.8839 }, photos: [photos.ward, photos.reception] },
    doctors: [
      { name: 'Dr. Meera (Demo)', specialties: ['heart'], qualification: 'MBBS, MD, DM (Demo)', experienceYears: 18, rupees: 900 },
      { name: 'Dr. Rohan (Demo)', specialties: ['bones'], qualification: 'MBBS, MS (Demo)', experienceYears: 14, rupees: 800 },
      { name: 'Dr. Sana (Demo)', specialties: ['women'], qualification: 'MBBS, MS (Demo)', experienceYears: 10, rupees: 700 },
    ],
    offers: [
      { kind: 'checkup', name: 'Full body check-up (Demo)', rupees: 1_499, minutes: 45, capacity: 4, tests: ['Complete blood count', 'Blood sugar', 'Lipid profile', 'Thyroid profile', 'Liver function', 'Kidney function'], preparation: 'Do not eat for 10 hours before. Water is fine.' },
      { kind: 'checkup', name: 'Heart check-up (Demo)', rupees: 1_999, minutes: 60, capacity: 2, tests: ['ECG', 'Lipid profile', 'Blood sugar', 'Blood pressure'], preparation: 'Do not eat for 10 hours before.' },
    ],
  },
  {
    place: { kind: 'clinic', name: 'Smile and Move Clinic (Demo)', addressLine: 'Demo Shop 3, Annapurna Road', area: 'Sudama Nagar', pincode: '452009', location: { latitude: 22.6953, longitude: 75.8345 }, photos: [photos.reception] },
    doctors: [
      { name: 'Dr. Dev (Demo)', specialties: ['dental'], qualification: 'BDS (Demo)', experienceYears: 6, rupees: 300 },
      { name: 'Tara (Demo)', specialties: ['physiotherapy'], qualification: 'BPT (Demo)', experienceYears: 5, rupees: 450 },
    ],
    offers: [{ kind: 'physiotherapy', name: 'Physiotherapy at home (Demo)', about: 'One session at your home.', rupees: 700, minutes: 45, travelMinutes: 30, radiusKm: 10, capacity: 1 }],
  },
]

const owner = await db.account.upsert({
  where: { phone_role: { phone: OWNER_PHONE, role: 'partner' } }, create: { phone: OWNER_PHONE, role: 'partner', name: 'Test Vendor' }, update: {},
})
const papers = (kind: string, n: number) => ({ council: 'Demo Council', registrationNumber: `DEMO-${kind}-${n}` })

for (const { place, doctors, offers } of demos) {
  const old = await db.healthPlace.findFirst({ where: { ownerId: owner.id, name: place.name } })
  if (old) {
    if (old.status !== 'approved') throw new Error(`${place.name} was only added in part. Remove it first.`)
    console.log(`${place.name} is there already`)
    continue
  }
  // Checked first, so a mistake in the list leaves no half clinic.
  const input = placeInputSchema.parse({ ...place, about: note, phone: OWNER_PHONE, city: 'Indore', state: 'Madhya Pradesh', registrationNumber: 'DEMO-0000', hours })
  const doctorInputs = doctors.map(({ rupees, ...doctor }, i) => doctorInputSchema.parse({ ...doctor, ...papers('D', i + 1), about: 'Demo doctor for testing.', languages: ['Hindi', 'English'], feePaise: rupees * 100, minutes: 20, onlineModes: ['video', 'audio'], onlineFeePaise: rupees * 100 }))
  const offerInputs = offers.map(({ rupees, ...offer }, i) => offerInputSchema.parse({ ...offer, ...papers('S', i + 1), pricePaise: rupees * 100 }))
  const { id } = await registerPlace(owner.id, input)
  for (const doctor of doctorInputs) await saveDoctor(id, doctor)
  for (const offer of offerInputs) await saveOffer(id, offer)
  // Shown to customers only now, when everything is in it.
  await db.$transaction([
    db.healthDoctor.updateMany({ where: { placeId: id }, data: { status: 'approved' } }),
    db.healthOffer.updateMany({ where: { placeId: id }, data: { status: 'approved' } }),
    db.healthPlace.update({ where: { id }, data: { status: 'approved' } }),
  ])
  console.log(`Added ${place.name}`)
}
// The demo doctors that were added before they consulted online. What the vendor chose stays.
for (const { name, rupees } of demos.flatMap(({ doctors }) => doctors)) {
  const { count } = await db.healthDoctor.updateMany({
    where: { name, onlineModes: { isEmpty: true }, place: { ownerId: owner.id } }, data: { onlineModes: ['video', 'audio'], onlineFeePaise: rupees * 100 },
  })
  console.log(count ? `${name} consults by video and audio` : `${name} consults online already`)
}
// Only where there is none: a photo that somebody uploaded stays.
for (const [name, photo] of Object.entries(portraits)) {
  const { count } = await db.healthDoctor.updateMany({ where: { name, photo: '', place: { ownerId: owner.id } }, data: { photo } })
  console.log(count ? `Added the photo of ${name}` : `${name} has a photo already`)
}
for (const [name, banner] of Object.entries(bannersOf)) {
  const { count } = await db.healthDoctor.updateMany({ where: { name, banner: '', place: { ownerId: owner.id } }, data: { banner } })
  console.log(count ? `Added the banner of ${name}` : `${name} has a banner already`)
}
// Two banners to look at. What an admin saved stays.
const { count } = await db.healthSetting.createMany({
  data: [
    {
      key: 'banners',
      updatedBy: owner.id,
      value: healthcareBannersSchema.parse([
        { id: randomUUID(), image: photos.stethoscope, badge: 'Preventive care', title: 'Health check-ups', subtitle: 'Choose a package and a time', buttonText: 'See packages', linkType: 'service', linkValue: 'checkup' },
        { id: randomUUID(), image: photos.ward, title: 'Hospitals near you', subtitle: 'Find a doctor and book a visit', buttonText: 'See hospitals', linkType: 'service', linkValue: 'hospital' },
      ]),
    },
  ],
  skipDuplicates: true,
})
console.log(count ? 'Added 2 banners' : 'The banners of the admin stay')
await db.$disconnect()

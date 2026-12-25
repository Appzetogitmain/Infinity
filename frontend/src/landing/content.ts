/**
 * Words of the landing page, from the Scope of Work and the Phase 1 summary in docs/.
 * `ready` marks a service that already works in the apps. Update it when a module is built.
 */
export type Service = {
  name: string
  /** Ends the sentence "One app for ..." at the top of the page. */
  say: [string, string]
  text: string
  ready?: boolean
}

/** Phase 1: the first 12 of the planned categories. The order is also the order in images/services.webp. */
export const services: Service[] = [
  {
    name: 'Rides',
    say: ['the ride', 'home'],
    text: 'Cabs, bikes and autos, airport and outstation trips.',
    ready: true,
  },
  {
    name: 'Food & dining',
    say: ['tonight’s', 'dinner'],
    text: 'Order from restaurants near you and follow it home.',
    ready: true,
  },
  {
    name: 'Grocery',
    say: ['this week’s', 'groceries'],
    text: 'Fresh and packaged daily needs from nearby stores.',
    ready: true,
  },
  {
    name: 'Home services',
    say: ['a leaking', 'tap'],
    text: 'Cleaning, plumbing, electrical, painting and AC work.',
  },
  {
    name: 'Repairs',
    say: ['a cracked', 'screen'],
    text: 'Devices, appliances and vehicles, after a clear quote.',
  },
  {
    name: 'Healthcare',
    say: ['a doctor’s', 'visit'],
    text: 'Verified doctors and hospitals, visits and online consults.',
  },
  {
    name: 'Fitness & sports',
    say: ['a gym', 'nearby'],
    text: 'Gyms, classes, trainers and sports grounds.',
  },
  {
    name: 'Pet care',
    say: ['the dog’s', 'haircut'],
    text: 'Vets, grooming, boarding, walks and pet products.',
  },
  {
    name: 'Warehousing',
    say: ['storing', 'stock'],
    text: 'Store goods and have orders picked, packed and sent.',
  },
  {
    name: 'B2B procurement',
    say: ['a bulk', 'order'],
    text: 'Verified suppliers, quotations and purchase orders.',
  },
  {
    name: 'Beauty & spa',
    say: ['a salon', 'day'],
    text: 'Salon, spa and home beauty visits and packages.',
  },
  {
    name: 'Laundry',
    say: ['clean', 'shirts'],
    text: 'Pickup, tracking for each garment and monthly plans.',
  },
]

/** The 49 master categories of the Scope of Work as one sentence. The first 12 come with their picture. */
export const first = [
  'mobility',
  'food',
  'grocery',
  'home services',
  'repairs',
  'healthcare',
  'fitness',
  'pet care',
  'warehousing',
  'B2B procurement',
  'beauty',
  'laundry',
]
export const later = [
  'shopping',
  'courier',
  'professional services',
  'construction',
  'property',
  'society and community',
  'travel',
  'education',
  'jobs',
  'events and weddings',
  'hospitality',
  'parking and EV',
  'equipment rental',
  'family and senior support',
  'security',
  'recycling',
  'water, solar and energy',
  'agriculture',
  'manufacturing',
  'testing and certification',
  'office and workplace',
  'marketing',
  'technology and AI',
  'finance',
  'legal',
  'international trade',
  'franchise',
  'digital products',
  'smart home',
  'storage and moving',
  'sports equipment',
  'government services',
  'emergency assistance',
  'memberships',
  'news',
  'automotive sales',
  'insurance',
]

/** One food order, from the first tap to the rating. The phones in phones.tsx show the same six moments. */
export const steps = [
  { title: 'Choose', text: 'You pick your dishes and see the full price before you confirm.' },
  { title: 'Accept', text: 'The restaurant’s phone rings until somebody answers.' },
  { title: 'Collect', text: 'While the food is cooking, a delivery partner takes the job.' },
  { title: 'Follow', text: 'You see every step on the way, from the kitchen to your door.' },
  {
    title: 'Confirm',
    text: 'You tell the partner a 4-digit code. Without it, the order stays open.',
  },
  { title: 'Rate', text: 'You say how it was, and the partner sees what they earned.' },
]

/** `from` and `to` are places in the list of services. */
export const connections = [
  {
    from: 3,
    to: 4,
    title: 'A home visit becomes a repair',
    text: 'An AC professional finds a fault. You approve, and a repair request opens with the details filled in.',
  },
  {
    from: 5,
    to: 0,
    title: 'An appointment comes with a ride',
    text: 'Ask for an accessible ride to the doctor. The driver is never told the medical reason.',
  },
  {
    from: 0,
    to: 2,
    title: 'A driver carries more than people',
    text: 'Drivers who choose to can bring food, groceries and laundry between rides.',
  },
  {
    from: 9,
    to: 1,
    title: 'A company uses one account',
    text: 'Staff transport, office meals, fitness and purchasing, managed in one place.',
  },
]

/** The word for "endless" in nine scripts. Each has its own small font file. */
export const anant = [
  { word: 'अनंत', font: 'devanagari', language: 'Hindi', code: 'hi' },
  { word: 'অনন্ত', font: 'bangla', language: 'Bengali', code: 'bn' },
  { word: 'అనంతం', font: 'telugu', language: 'Telugu', code: 'te' },
  { word: 'அனந்தம்', font: 'tamil', language: 'Tamil', code: 'ta' },
  { word: 'અનંત', font: 'gujarati', language: 'Gujarati', code: 'gu' },
  { word: 'ಅನಂತ', font: 'kannada', language: 'Kannada', code: 'kn' },
  { word: 'അനന്തം', font: 'malayalam', language: 'Malayalam', code: 'ml' },
  { word: 'ଅନନ୍ତ', font: 'odia', language: 'Odia', code: 'or' },
  { word: 'ਅਨੰਤ', font: 'gurmukhi', language: 'Punjabi', code: 'pa' },
]

export const promises = [
  { title: 'You sign in with your phone', text: 'A one-time code, and no password to remember.' },
  {
    title: 'Your code closes the job',
    text: 'A ride or a delivery ends only with the code on your phone.',
  },
  {
    title: 'Partners are checked first',
    text: 'A driver or business is approved before going live.',
  },
  { title: 'The price comes first', text: 'You see what you pay, then you decide.' },
  { title: 'Every step is on record', text: 'Each change of an order is saved with its time.' },
]

/** The two apps for partners. */
export const partners = [
  {
    icon: 'vendor',
    app: 'Infinity Vendor',
    title: 'Run a business?',
    text: 'Restaurants, stores and service professionals register in the Vendor app.',
    points: [
      'Orders ring until you answer',
      'Ask for a delivery partner again in one tap',
      'Menu, stock and earnings in one place',
    ],
  },
  {
    icon: 'captain',
    app: 'Infinity Captain',
    title: 'Drive or deliver?',
    text: 'Sign up in the Captain app, send your details and start once you are approved.',
    points: [
      'Go online with one switch',
      'Rides and deliveries in the same app',
      'Your trips and earnings, day by day',
    ],
  },
] as const

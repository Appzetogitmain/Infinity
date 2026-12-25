/**
 * Words of the landing page, from the Scope of Work and the Phase 1 summary in docs/.
 * `ready` marks a service that already works in the apps. Update it when a module is built.
 */
import {
  BadgeCheck,
  Building2,
  Car,
  Dumbbell,
  History,
  IndianRupee,
  KeyRound,
  PawPrint,
  Scissors,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Stethoscope,
  UtensilsCrossed,
  Warehouse,
  Wrench,
  House,
  type LucideIcon,
} from 'lucide-react'

export type Service = { icon: LucideIcon; name: string; text: string; ready?: boolean }

/** Phase 1: the first 12 of the planned categories. */
export const services: Service[] = [
  {
    icon: Car,
    name: 'Mobility',
    text: 'Cabs, bikes and autos, airport and outstation trips.',
    ready: true,
  },
  {
    icon: UtensilsCrossed,
    name: 'Food & Dining',
    text: 'Order from restaurants near you and follow it home.',
    ready: true,
  },
  {
    icon: ShoppingBasket,
    name: 'Grocery',
    text: 'Fresh and packaged daily needs from nearby stores.',
    ready: true,
  },
  {
    icon: House,
    name: 'Home Services',
    text: 'Cleaning, plumbing, electrical, painting and AC work.',
  },
  { icon: Wrench, name: 'Repairs', text: 'Devices, appliances and vehicles, after a clear quote.' },
  {
    icon: Stethoscope,
    name: 'Healthcare',
    text: 'Verified doctors and hospitals, visits and online consults.',
  },
  { icon: Dumbbell, name: 'Fitness & Sports', text: 'Gyms, classes, trainers and sports grounds.' },
  { icon: PawPrint, name: 'Pet Care', text: 'Vets, grooming, boarding, walks and pet products.' },
  {
    icon: Warehouse,
    name: 'Warehousing',
    text: 'Store goods and have orders picked, packed and sent.',
  },
  {
    icon: Building2,
    name: 'B2B Procurement',
    text: 'Verified suppliers, quotations and purchase orders.',
  },
  { icon: Scissors, name: 'Beauty & Spa', text: 'Salon, spa and home beauty visits and packages.' },
  { icon: Shirt, name: 'Laundry', text: 'Pickup, tracking for each garment and monthly plans.' },
]

export const numbers = [
  { value: '49', label: 'service categories planned' },
  { value: '500+', label: 'services in the full catalogue' },
  { value: '12', label: 'modules in the first phase' },
  { value: 'PAN', label: 'India, one city at a time' },
]

export const steps = [
  { title: 'Choose', text: 'Pick a service and see the price before you confirm.' },
  { title: 'Accept', text: 'A partner near you takes the job and you are told at once.' },
  { title: 'Follow', text: 'Watch each step of it in the app.' },
  {
    title: 'Confirm',
    text: 'A one-time code closes the important steps, like a ride or a delivery.',
  },
  { title: 'Rate', text: 'Say how it went. The partner is paid after the platform commission.' },
]

export const connections = [
  {
    tag: 'Home visit → Repair',
    text: 'An AC professional finds a fault. You approve, and a repair request opens with the details filled in.',
  },
  {
    tag: 'Doctor → Ride',
    text: 'After booking an appointment, ask for an accessible ride. The medical reason is never shared with the driver.',
  },
  {
    tag: 'One driver network',
    text: 'Drivers who choose to can carry food, grocery and laundry orders between rides.',
  },
  {
    tag: 'One company account',
    text: 'A business runs staff transport, office meals, fitness and purchasing from one place.',
  },
]

export const promises = [
  {
    icon: Smartphone,
    title: 'Sign in with your phone',
    text: 'A one-time code, no password to remember.',
  },
  {
    icon: KeyRound,
    title: 'Codes at the door',
    text: 'Rides and deliveries close only with your code.',
  },
  {
    icon: BadgeCheck,
    title: 'Partners checked first',
    text: 'A driver or business is approved before going live.',
  },
  {
    icon: IndianRupee,
    title: 'Price before you confirm',
    text: 'You see what you pay, then you decide.',
  },
  {
    icon: History,
    title: 'Every step on record',
    text: 'Each change of an order is saved with its time.',
  },
]

/** The 49 master categories of the Scope of Work, in its order. */
export const categories = [
  'Mobility & Transportation',
  'Food & Dining',
  'Grocery & Daily Needs',
  'Shopping & E-Commerce',
  'Home Services',
  'Repairs & Maintenance',
  'Courier & Delivery',
  'Warehousing & Fulfilment',
  'B2B Procurement',
  'Professional Services',
  'Construction & Projects',
  'Property & Real Estate',
  'Society & Community',
  'Healthcare & Medical',
  'Fitness & Sports',
  'Beauty, Salon & Spa',
  'Travel & Holidays',
  'Education & Courses',
  'Jobs & Recruitment',
  'Laundry & Lifestyle',
  'Events & Weddings',
  'Hospitality',
  'Parking, EV & Vehicles',
  'Equipment Rental',
  'Pet Care',
  'Family & Senior Support',
  'Security & Safety',
  'Waste & Recycling',
  'Water, Solar & Energy',
  'Agriculture & Rural',
  'Manufacturing',
  'Testing & Certification',
  'Office & Workplace',
  'Marketing & Media',
  'Technology, Software & AI',
  'Finance & Administration',
  'Legal & Compliance',
  'International Trade',
  'Franchise & Business',
  'Digital Products',
  'Smart Home & IoT',
  'Storage & Moving',
  'Sports Equipment',
  'Government & Citizen Services',
  'Emergency Assistance',
  'Memberships & Rewards',
  'News & Information',
  'Automotive Sales',
  'Insurance',
]

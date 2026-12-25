import { z } from 'zod'

/** The services a partner can tick, from the features in `docs/modules`. */
export const services = {
  'home-services': ['Cleaning', 'Pest control', 'Plumbing', 'Electrical', 'Carpentry', 'Painting', 'AC services', 'Appliances', 'Gardening', 'Water tank', 'Home shifting'],
  repairs: ['Mobile', 'Laptop and computer', 'Television', 'Refrigerator', 'Washing machine', 'AC', 'Electrical', 'Plumbing', 'Vehicle', 'Furniture', 'Industrial', 'Annual maintenance'],
  healthcare: ['Doctor', 'Hospital', 'Clinic', 'Home healthcare', 'Physiotherapy', 'Dental care', 'Eye care', 'Elderly care', 'Counselling', 'Health check-ups', 'Ambulance'],
  fitness: ['Gym', 'Personal training', 'Yoga', 'Zumba', 'Swimming', 'Sports coaching', 'Fitness classes', 'Nutrition', 'Sports ground', 'Equipment'],
  'pet-care': ['Veterinary', 'Grooming', 'Boarding', 'Daycare', 'Walking', 'Training', 'Food and accessories', 'Adoption', 'Pet transport', 'Livestock'],
  warehousing: ['Storage', 'Fulfilment', 'Dark store', 'Cold storage', 'Packaging', 'Returns', 'Distribution', 'Warehouse rental', 'Transport'],
  b2b: ['Grocery wholesale', 'FMCG', 'Restaurant supply', 'Office supplies', 'Industrial supplies', 'Construction materials', 'Medical supplies', 'Packaging', 'Electronics', 'Agriculture'],
  beauty: ['Hair', 'Skin care', 'Makeup', 'Salon', 'Spa', 'Nail care', 'Grooming', 'Bridal', 'At home', 'Beauty products', 'Beauty academy'],
  laundry: ['Washing', 'Dry cleaning', 'Ironing', 'Shoe cleaning', 'Bag cleaning', 'Carpets and curtains', 'Sofa cleaning', 'Pickup and delivery', 'Alterations'],
} as const
/** The businesses that register here, because their module is not built yet. Each one is a module id. */
export type ApplyBusiness = keyof typeof services

const text = (least: number, most: number, wrong: string) => z.string().trim().min(least, wrong).max(most, `Use at most ${most} letters.`)
export const formSchema = z.object({
  name: text(2, 80, 'Enter the name of your business.'),
  owner: text(2, 80, 'Enter your name.'),
  services: z.array(z.string()).min(1, 'Choose at least one service.'),
  address: text(5, 200, 'Enter the address.'),
  city: text(2, 60, 'Enter the city.'),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, 'Enter a 6-digit pincode.'),
  gst: z.string().trim().toUpperCase().regex(/^$|^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'This is not a GST number.'),
  about: z.string().trim().max(500, 'Use at most 500 letters.'),
})
export type Form = z.infer<typeof formSchema>
export type Field = keyof Form

/** A registration is told apart from other requests by its topic. The admin panel looks for the same words. */
export const TOPIC = 'Partner registration'

/** The registration as the support team reads it. */
export const toRequest = (module: ApplyBusiness, form: Form, phone: string) => ({
  kind: 'enquiry' as const,
  module,
  topic: TOPIC,
  subject: `${TOPIC}: ${form.name}`,
  message: [
    ['Business', form.name],
    ['Owner', form.owner],
    ['Phone', `+91 ${phone}`],
    ['Services', form.services.join(', ')],
    ['Address', `${form.address}, ${form.city} ${form.pincode}`],
    ['GST', form.gst],
    ['About', form.about],
  ].flatMap(([label, value]) => (value ? [`${label}: ${value}`] : [])).join('\n'),
})

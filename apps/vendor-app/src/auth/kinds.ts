import type { PartnerType } from '../partners'

type Kind = {
  /** A few examples, under the name in the choice of services. */
  examples: string
  /** What the name of such a business is called on its form, and an example of one. */
  nameLabel: string
  nameExample: string
  /** What is worth telling about such a business. */
  about: string
}

/** The words of each kind of partner. A new kind in `partners.tsx` must be added here too. */
export const kinds: Record<PartnerType, Kind> = {
  restaurant: { examples: 'Restaurant, café, bakery', nameLabel: 'Restaurant name', nameExample: 'Sharma Family Restaurant', about: '' },
  seller: { examples: 'Kirana, fruits, dairy', nameLabel: 'Store name', nameExample: 'Gupta Kirana Store', about: '' },
  'home-services': { examples: 'Cleaning, plumbing, AC', nameLabel: 'Business name', nameExample: 'Quick Fix Home Services', about: 'Years of experience, size of your team, areas you cover' },
  repairs: { examples: 'Mobile, laptop, vehicle', nameLabel: 'Shop name', nameExample: 'City Mobile Repair', about: 'Years of experience, brands you repair, visits at home' },
  healthcare: { examples: 'Doctor, clinic, nurse', nameLabel: 'Clinic or hospital name', nameExample: 'Verma Clinic', about: 'Specialities, years of practice, opening days' },
  fitness: { examples: 'Gym, yoga, coaching', nameLabel: 'Gym or studio name', nameExample: 'Iron House Gym', about: 'Trainers, equipment, batches for women or children' },
  'pet-care': { examples: 'Vet, grooming, boarding', nameLabel: 'Clinic or shop name', nameExample: 'Happy Paws', about: 'Animals you take, years of experience, visits at home' },
  warehousing: { examples: 'Storage, packing, dispatch', nameLabel: 'Company name', nameExample: 'Malwa Warehouses', about: 'Space in square feet, cold rooms, how trucks reach you' },
  b2b: { examples: 'Wholesale, bulk orders', nameLabel: 'Company name', nameExample: 'Mehta Traders', about: 'What you supply, smallest order, cities you deliver to' },
  beauty: { examples: 'Hair, makeup, massage', nameLabel: 'Salon or parlour name', nameExample: 'Glow Beauty Salon', about: 'Size of your team, brands you use, visits at home' },
  laundry: { examples: 'Washing, ironing, dry cleaning', nameLabel: 'Laundry name', nameExample: 'Fresh Fold Laundry', about: 'Machines, how fast you return clothes, areas you cover' },
}

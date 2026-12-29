# M08: Pet Care & Animal Services

Folder: `pet-care` · Reference: CAT-025 · Owner: Dev 2

**Roles:** Pet owner, Vet/clinic, Pet sitter/walker, Shelter/adoption partner, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M08-F01 | Veterinary | Veterinary Doctor Discovery | ☐ |
| M08-F02 | Pet Clinic | Pet Health Appointments | ☐ |
| M08-F03 | Pet Grooming | Bathing, Haircut | ☐ |
| M08-F04 | Pet Boarding | Short-term and Long-term Boarding | ☐ |
| M08-F05 | Pet Daycare | Daily Pet Care | ☐ |
| M08-F06 | Pet Walking | Dog Walking | ☐ |
| M08-F07 | Pet Training | Obedience Training | ☐ |
| M08-F08 | Pet Food | Pet Food Marketplace | ☐ |
| M08-F09 | Pet Accessories | Collars, Toys, Beds | ☐ |
| M08-F10 | Pet Adoption | Adoption Listings | ☐ |
| M08-F11 | Pet Sitting | Home Pet Care | ☐ |
| M08-F12 | Pet Transport | Pet Pickup and Transport | ☐ |
| M08-F13 | Pet Insurance | Authorized Insurance Referrals | ☐ |
| M08-F14 | Pet Photography | Pet Photoshoots | ☐ |
| M08-F15 | Livestock Services | Qualified Animal Care Services | ☐ |

## Main flow

The brief gives none. The five flows of the PRD (`docs/Infinity_PRD_12_Modules.pdf`, pages 179 to 183) were approved on 2026-12-26, as the pet care developer reports. The PRD has the meaning, the time limit and who may make each change.

| Flow | Used for | Normal path | Other endings |
|---|---|---|---|
| Pet service | Clinic, grooming, training, photography, livestock | requested → confirmed → checked_in → in_service → completed | declined, refused, no_show, cancelled |
| Pet stay | Boarding, daycare, sitting | requested → accepted → confirmed → checked_in → in_care → ready_for_pickup → completed | declined, cancelled; emergency during care |
| Walk and trip | Walking, transport | requested → assigned → pet_received → in_progress → returned | unfilled, cancelled; incident on the way |
| Pet product | Food, accessories | awaiting_payment → placed → packed → shipped → delivered → completed | rejected, cancelled, return_requested, returned |
| Adoption | Adoption. No payment, so its own table and not an order | submitted → screening → meeting → approved → adopted | rejected, withdrawn |

## Suggested data

PetProfile, Vet, Clinic, Appointment, BoardingBooking, DaycareSlot, Walk, Product, AdoptionListing, InsuranceReferral

## Technical notes

- Vet registration verification before listing (similar to healthcare).
- Pet profile with species, vaccination and medical history; health data handling applies.
- Walk tracking needs GPS; boarding needs check-in/check-out and daily update media.
- Adoption listings need moderation and fraud checks.

## Revenue

Booking commission, product sales commission, partner subscriptions.

## Open questions

See [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md). Pet food is multi-seller and insurance is a referral only. Where the PRD is silent, the recommended answer was taken and written there. A vet still has to confirm the vaccinations for boarding and daycare, and a lawyer the insurance texts.

## Release 1 plan

All six steps are written, with their screens in the two apps and the admin panel. The migration has not run on any database, so none of it was tried with a real one, on a phone or with a real payment. Content, from page 185 of the PRD: pet profile, F01 Veterinary, F02 Pet Clinic, F03 Grooming and F06 Walking. It uses the pet service flow and the walk and trip flow.

### Screens

| Where | Screens |
|---|---|
| Customer app | My pets (add, edit, vaccinations, health notes); find a vet, clinic or groomer with filters; emergency vets with a call button; provider page; booking (pet, service, place, slot); my bookings with notes, bill and extra charges to approve; walk request; live walk map and summary; review |
| Vendor app | Registration with papers; the wait for approval; today's pets; bookings to accept or decline; check-in with vaccination and skin check; visit notes, vaccine and next date; bill; services with prices; hours and closed days; walk requests; the walk itself (codes, photo, start, events, end); incident button; earnings |
| Admin panel | Dashboard; provider approval with papers and registration date; bookings; walks; incident desk; reviews; commission, fees and time limits; payouts |

Walkers use the Vendor app and are not in the driver pool. The Driver app has no pet care work until F12 Pet Transport in Release 3.

### Tables

A new file `backend/prisma/schema/pet-care.prisma`. Only new tables, and two relation lines on `Order` in `core.prisma`.

| Table | Holds |
|---|---|
| `pet_profiles` | Owner, species, breed, birth date, weight, sex, size, coat, temperament, photo, microchip |
| `pet_health_records` | Vaccination with batch and dates, allergy, medicine or paper of one pet |
| `pet_consents` | Which provider may see the health records of which pet, and until when |
| `pet_providers` | Partner account, kinds of work, address and area, animals treated, registration number and its last valid day, emergency hours, approval |
| `pet_provider_documents` | Papers for the approval. Private files |
| `pet_services`, `pet_service_prices` | Service of a provider, at the center, at home or in a van, with price and minutes by species and size |
| `pet_provider_hours` | Weekly hours for the center, for homes and for emergencies. Closed days and how many pets at once are on the provider |
| `pet_bookings` | Service part of an order: pet, provider, service, slot, place, checks, notes, payment |
| `pet_bill_lines` | Each treatment or extra charge, with the owner's approval |
| `pet_walks`, `pet_walk_pets` | Walk part of an order: pets, walker, time, handling notes, codes, photos, summary |
| `pet_walk_points`, `pet_walk_events` | Route of a walk, deleted after a set time, and what happened on it |
| `pet_incidents` | Lost pet, injury or conflict, and what our team did |
| `pet_reviews`, `pet_payouts`, `pet_settings` | As in Food and Grocery |

### API

Under `/api/v1/pet-care`, contracts in `shared/contracts/pet-care`.

| Who | Routes |
|---|---|
| Customer | `/pets`, `/pets/photo`, `/pets/:id`, `/pets/:id/health`, `/pets/:id/consents`; `/providers`, `/providers/emergency`, `/providers/:id` and under it `/slots`, `/quote`, `/bookings`; `/bookings` and under one `/cancel`, `/extras`, `/review`; `/walks/prices`, `/walks` and under one `/live`, `/cancel`, `/review`; `/incidents` |
| Partner | `/partner/photo`, `/partner/providers` and, under one provider, `/accepting`, `/documents`, `/summary`, `/services`, `/hours`, `/bookings`, `/walk-offers`, `/walks`, `/incidents`, `/earnings` |
| Admin | `/admin/summary`, `/admin/providers` and under one `/decision`, `/active`, `/commission`, `/documents`, `/money`, `/payouts`; `/admin/bookings`, `/admin/walks`, `/admin/incidents`, `/admin/reviews`, `/admin/settings`, `/admin/money` |

### Rules that need care

- **Approval.** Everyone needs an identity paper, a vet also the registration paper and a registration that has not ended. A change of the work, the vet or the registration, or a new needed paper, hides an approved partner until an admin approves again. An answer is refused when the partner has sent something newer than the admin sees.
- **Papers and photos from a phone.** On Android the Vendor app opens the camera or the gallery (`PhotoPickerModule.kt`). It has none on iOS. An admin can still add a paper for a partner, which is written to the audit log.
- **Starting work.** A visit, lesson, walk, trip, sitting visit, photo session or farm visit can begin at most 60 minutes before the agreed time (`EARLY_MINUTES` in `days.ts`). For a farm visit the time of the arrival counts, because it may be sent later.
- **One place at a time.** A pet with a boarding or daycare stay on a day cannot get a second one on that day, with any partner. A new stay may start on the day of the pickup.
- **Coat of an adopted animal.** The shelter writes it, because grooming is priced by it. An animal that was listed before this was asked gets "short", and the adopter is told to look through the profile.
- **Slots.** The provider's row is locked while a slot is booked, so the last place is sold once.
- **Vet registration.** A provider whose registration has ended is hidden and cannot be booked. This is checked at each search and booking, not only by a job.
- **Health data.** A clinic sees it only with the owner's consent, and each look is written to the audit log. Papers are private files. Notes are encrypted with `ENCRYPTION_KEY`. Nothing of it goes to the logs.
- **Paying.** Online once a partner has taken the work, or in cash at the visit. The partner writes down the cash, which must be exactly what is still to pay. All refunds go to the customer's balance.
- **Cancelling.** The owner gets everything back until 6 hours before (an admin can change the hours, and the apps show them), and everything except the visit fee after that. The same fee is kept for a pet that is refused for safety and for a no-show. When the partner cancels, everything goes back. Someone who has not paid owes nothing.
- **Price of a walk.** Set by an admin for 20, 30 and 60 minutes. It is 0 until then, which means the walk is not offered.
- **Bill.** The order total stays as it was booked. The final amount is the sum of the approved bill lines, kept in the module as Mobility does for rentals.
- **Walk place.** The owner sees it only from the start to the end of the walk. The points are deleted after 30 days, which an admin can change.
- **Before a walk.** A walker sees the temper of each dog before taking the walk.
- **Time limits.** The job `pet-care.time-limits` runs each minute: it ends requests nobody answered and deletes old walk points.
- **Limits.** 30 minutes for a partner to answer, 15 minutes to find a walker. An admin can change them.

### What it needs from shared code

Release 1 can start without changing `backend/src/core`. Only push messages to customers may need it, and they can come later. A module can use several flows, as Mobility does, and slots, consent, papers and reviews stay in this module. These lines outside the module folders are needed:

| Where | What | Why |
|---|---|---|
| `backend/prisma` | `pet-care.prisma`, two lines in `core.prisma`, one migration | Tables. The database is also the live one, so Ankit has to allow running it |
| `shared/contracts/pet-care` | The contracts | Contract first |
| `backend/src/modules/index.ts`, `backend/src/jobs/index.ts` | Register the module and one job | Time limits |
| `apps/customer-app/App.tsx`, `apps/vendor-app/src/partners.tsx`, `frontend/src/admin/modules.ts`, `Vendors.tsx` | Register the screens | Opens the module |
| `apps/vendor-app/android` | A service that keeps sending the place while the screen is off, as in the Driver app | Walk tracking |
| `apps/customer-app/android` and `core/notifications` | Push to customers | Each important step. Done on 2026-12-28, see `notices.ts` in the module |

### Order of work

1. Contracts, tables and migration: written, migration not run
2. Pet profiles, providers and approval, with their screens in the three places: written
3. Services, hours, slots and bookings for clinics and groomers: written
4. Check-in, notes, vaccinations, consent and bill: written
5. Walks with codes, tracking and incidents: written
6. Reviews, earnings, payouts and admin figures: written

Each step is one small pull request with its tests. The acceptance points on pages 186 to 192 of the PRD become the tests.

## Release 2 plan

All steps are built. Content, from page 185 of the PRD: F04 Boarding, F05 Daycare, F11 Sitting and F07 Training. The first three use the pet stay flow, training uses the pet service flow of Release 1.

### How the four features fit together

- **One stay, three kinds.** Boarding (nights), daycare (days) and sitting (visits or nights at the owner's home) are one kind of order. Boarding and daycare share the table `pet_stays`; sitting has its own tables, because it is made of visits. Each adds only what is special about it.
- **Training is bookings.** The assessment and each lesson are `pet_bookings` with their slots, check-in and notes. New are the plan of the trainer, the skills and the homework. A lesson that nobody wrote down ends by itself a day later: it counts when it was started.
- **Packs.** A monthly daycare plan and a paid set of lessons are both a number of units with an end date. Core has the folder `core/subscriptions` for this (X-22), but it is empty. The pack stays in this module, with entries that are never edited, so that it can move to core later. A day or lesson that fails because of the partner gives the owner at least 14 more days.
- **Reused as they are:** pets, health records and consent, approval of partners, bill lines, reviews, incidents, payouts, settings and the job for time limits.

### Screens

| Where | Screens |
|---|---|
| Customer app | Find boarding, daycare, a sitter or a trainer by dates, animal and size; request with food, medicine, routine and emergency consent; pay after the answer; feed of daily updates; handover and pickup codes; people who may collect; daycare trial and days left; sitting visits, access and key; training plan, lessons, skills and homework |
| Vendor app | Work kinds "boarding", "daycare", "sitting" and "training"; spaces with sizes and prices; calendar with free spaces; requests; check-in and check-out; daily update with photo; emergency; trial result and groups; today's visits with their task list; assessment, plan, skills and homework |
| Admin panel | Stays; missing updates; plans and packs; the police check of sitters; partners paused after a cruelty report; new limits and fees; figures for stays and training |

### Tables

They go in `pet-care.prisma` with a second migration, and two more relation lines on `Order` in `core.prisma` (stay and pack).

| Table | Holds |
|---|---|
| `pet_spaces` | Spaces of a partner for boarding or daycare: species, sizes, how many, price for a night, day or half day |
| `pet_stays` | Stay part of an order: kind, pet, partner, space, first and last day, food plan, medicine, the vet and spending limit for an emergency, handover, codes, condition at the return, payment |
| `pet_stay_updates` | Daily note with photos, meals and how the pet is |
| `pet_stay_contacts` | Backup contact and the people who may collect the pet |
| `pet_stay_lines` | Extras and vet bills of a stay, each with the owner's answer |
| `pet_trials` | Result of the behaviour check at one daycare, and the group by size and energy |
| `pet_visits` | Each visit of a sitter: time, code, place at check-in, tasks, photos |
| `pet_home_access` | Way in, door code (sealed), rooms that may be used, and who has the key since when |
| `pet_packs`, `pet_pack_entries` | Days or lessons bought, used, given back and expired. What is left is the sum of the entries |
| `pet_training_plans`, `pet_training_skills` | Assessment result, goals, lessons, homework, and each skill with its state |

Changes to tables of Release 1: `pack_id` on `pet_bookings`, a fixed vaccine name on `pet_health_records` (today it is free text, so it cannot be checked), and a pause for review, a training method and a police check on the partner.

### API

Under `/api/v1/pet-care`. The contracts come first in `shared/contracts/pet-care`.

| Who | Routes |
|---|---|
| Customer | `/stays/search` (each offer holds its price), `/providers/:id/stays`; `/stays` and under one `/cancel`, `/contacts`, `/access`, `/updates`, `/extras`, `/confirm-return`, `/review`; `/packs`; `/training-plans` and under one `/accept` |
| Partner | Under `/partner/providers/:providerId`: `/spaces`, `/calendar`, `/stays` and under one `/accept`, `/decline`, `/check-in`, `/not-taken`, `/updates`, `/trial`, `/emergency`, `/extras`, `/ready`, `/return`; `/visits`, `/training-plans` |
| Admin | `/admin/stays`, `/admin/missing-updates`, `/admin/packs`, `/admin/providers/:id/pause` |

### Rules that need care

- **Spaces.** Counted for each night, or each day in daycare. The partner's row is locked while a stay is requested, as for slots, so the last space is sold once. A request holds its space until it is declined, cancelled or too late.
- **Paying.** The PRD confirms a stay only when it is paid, so stays are paid online and not in cash. The partner has 12 hours to answer and the owner then 12 hours to pay. A stay of more than seven nights is paid week by week. When a week is not paid, the pet stays in care, our team calls the owner, and the partner is still paid for every night.
- **Cancelling.** Everything back until 3 days before. After that, less one night, one day or one visit. When the partner cancels, everything goes back and it counts on the partner's record. When nobody comes, or the partner cannot take the pet safely, one night is kept. This is not the 6-hour rule of visits.
- **Vaccination.** For shared spaces it must be valid until the last night. Checked when booking and again at check-in.
- **Daily update.** At least one with a photo each day. When it is missing, the partner sees it from 18:00 and our team from 21:00 (settings). The owner gets a push for the first news of each day.
- **Emergency.** The owner names a vet, a backup contact and a spending limit before the stay. The partner sees them at once in an emergency, and it opens an incident. A vet bill inside the limit counts at once, above it the owner agrees first. We take no commission on it.
- **Pickup.** The partner picks the person from the owner's list and enters the code of the owner's app. The owner confirms, or the stay ends by itself after a day. Late costs a fee from an hour after closing, and each further day a night.
- **Daycare.** It is booked day by day. The first day at a partner is always the trial, at the normal price. The partner writes the result before the pet goes home; after "passed" the owner can book more days there, after "failed" none. The group is the size of the pet and its energy. A half day is a space of its own with its own hours and price, and its places are counted apart. No group day without a passed trial. A pet leaves only with a listed person. A pack day is used at check-in, never at booking.
- **Access to a home.** The door code is sealed, shown only near the visit, and each look goes to the audit log. A replacement sitter sees nothing before the owner says yes. A sitter needs a police check to be approved.
- **Training.** No plan before the assessment. Lessons used are the lessons completed. The method is stated and cruel tools are banned. A cruelty report hides the trainer until our team has looked at it.

### Tests that decide when it is done

From the PRD, one test for each:

| Feature | Test |
|---|---|
| Boarding | A stay is refused when the vaccination ends before the last night. A missing update alerts the partner, then our team. No night is sold above the number of spaces |
| Daycare | No group day without a passed trial. No check-out to someone who is not listed. Days go down only at check-in |
| Sitting | The door code is hidden before and after the allowed time. Every visit has check-in, tasks and a photo. A replacement sees no access before approval |
| Training | No plan before the assessment. Used lessons match completed ones. A cruelty report hides the trainer |

### What it needs from others

| Who | What | If it is not there |
|---|---|---|
| Ankit | Permission for the second migration, after the one of Release 1 | Nothing works with the real database |
| Head, core | Push to the Customer app. Its owner has to be told of requests answered, payments due, daily updates and emergencies | Done on 2026-12-28 with `pushNotice` of core. A push can come late or never, so the partner must also call in an emergency |
| Head, core | SMS with own words. Core sends only login codes today | No SMS to the owner and the backup contact in an emergency |
| Head | The two lines in `core.prisma`, and whether packs stay in this module for now | Packs wait |

### Order of work

The numbers go on from Release 1. Each step is one small pull request with its tests.

7. Contracts, tables, the stay flow and its money rules, migration
8. Boarding: spaces, search by dates, request, answer, paying and cancelling
9. Care during a stay: check-in, daily updates, emergency, pickup, late fee, weekly payment
10. Daycare: trial, groups, single days, people who may collect
11. Packs and the monthly daycare plan
12. Sitting: visits, tasks, access and keys, replacement
13. Training: assessment, plan, lessons, skills and homework, first one-to-one, then in groups
14. Admin figures, settings and the last checks

Steps 8 and 9 come first because daycare and sitting build on them. Training needs only step 11, so it can move forward. Walks as a part of sitting and pickup by a driver (F12) are not in this release.

The answers marked "Release 2" in [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md) belong to the steps they name.

## Release 3 and 4

Built after Release 2: food and accessories, transport, photography, adoption, insurance and farm animals. How to try each one is in [M08-pet-care-testing.md](M08-pet-care-testing.md).

### How they join the module

Each feature has its own files, `<feature>.*.ts`, and describes itself in one `<feature>.feature.ts`: its routes, payments, earnings, alerts, time limits, and what shows on the first pages. `register.ts` puts them in the list of `features.ts`. In the apps, `features.tsx` does the same. A new feature needs no change in the others.

| Feature | Flow | Server | Tables |
|---|---|---|---|
| Food, accessories | Pet product | `shop.*` | `pet_products`, variants, offers, batches, orders, returns, vet notes, safety reports |
| Transport | Walk and trip | `transport.*` | `pet_vehicles`, `pet_trips` and their points |
| Photography | Pet service | `photography.*` | `pet_shoots`, packages, photos, portfolio |
| Adoption | Its own, without an order | `adoption.*` | `pet_adoption_…` |
| Insurance | None, only a contact with consent | `insurance.*` | `pet_insurance_pages`, `pet_insurance_referrals` |
| Farm animals | Pet service | `livestock.*` | `pet_farm_services`, `pet_farm_visits`, `pet_farm_notes` |

### Rules that need care

- **Shop.** One order has one seller. Stock leaves the shelf with the order and comes back when it is not paid in 10 minutes. The batch of each piece is kept, so a stopped batch finds every buyer. A prescription diet needs a valid note of a vet.
- **Transport.** Only approved vehicles get trips. The pet changes hands with a code and a photo. The driver is a Pet Care partner in the Vendor app and not a Mobility driver, because modules never import each other.
- **Photography.** An advance after the yes, the rest before the photos open. Photos are private files.
- **Adoption.** Nobody pays for an animal. Our team reads every listing before customers see it. The shelter sees the phone after its first answer and the address from the meeting on.
- **Insurance.** Nothing is sent without consent to the exact details shown. No price, no ranking, no advice.
- **Farm animals.** Treatments work without a network and are saved once. The end of the waiting period for milk, meat and eggs is always shown.

### Not there

- Subscriptions and one product record with Grocery (X-04), warehouses (X-16) and pet tags in the dispatch of core (X-12): core has none of them yet
- SMS to customers: core sends none
- Watermarks on previews, saving photos to the gallery, videos as homework
- Splitting a fare between two drivers

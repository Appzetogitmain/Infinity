# M08: Pet Care & Animal Services

Owner: Dev 2 · Folder: `pet-care` · [Spec](../../modules/M08-pet-care.md)

**Status:** In progress. [Release 1](../../modules/M08-pet-care.md#release-1-plan) (vets, clinics, grooming, dog walking) is on `main`. Of [Release 2](../../modules/M08-pet-care.md#release-2-plan), boarding and daycare are built. Nothing works with the real server until the three migrations run there. The other 9 features are not started.

## Done

- The five status flows of the PRD are approved, and the questions about pet food, insurance, paying and late cancelling are answered (2026-12-26, as the pet care developer reports)
- Contracts, 18 tables, the booking and walk flows, and the rules for bills and refunds
- Customer app: pets with health records and who may see them; finding and booking a vet, clinic or groomer; emergency clinics to call; extra charges to approve; dog walks with codes and a live map; paying, cancelling, reviews and reporting a problem
- Vendor app: registration and papers; services, prices, hours and closed days; answering, check-in, notes, vaccinations and bill; walks with codes, photos and tracking; cash; earnings. On Android it takes photos and papers with the camera or gallery and sends the place of a walk with the screen off
- Admin panel: figures, approval, bookings, walks, incident desk, reviews, partner payments, prices and rules, support
- Boarding, in both apps and the admin panel: spaces with prices and needed vaccinations, a calendar, search by days, request and answer, online payment (week by week when long), check-in with code and photo, daily updates, emergency and vet bills, pickup by a listed person, late fee, review, and the missing updates for our team
- Daycare: booked day by day with the same steps as boarding. The first day is a trial, and only a passed one allows more days
- A job each minute for the time limits
- Unit tests of the rules and of whole journeys (`backend/src/modules/pet-care/tests`). They use a stand-in for the database (`memory-db.ts`)
- Tried in a browser with that stand-in: a clinic visit and a dog walk from request to cash and review, a problem report, a boarding stay from request to review with an emergency and two vet bills, a daycare trial day, and the admin pages. The Vendor app also builds for Android

## In progress

- Nothing

## Next

- Run the three migrations with the next deploy, after a backup, then try everything with the real database, on phones, with an online payment and with a walk outdoors
- An admin sets the walk prices. They are 0, so no walk is offered until then
- Push messages to customers. Until then they see news only while the app is open
- Photos and walk tracking for the Vendor app on iOS
- Release 2, steps 11 to 14: packs, sitting, training and the last checks
- Release 3 and 4: food, accessories, transport, photography, adoption, insurance and livestock. Not planned yet

## Blocked

- **The migrations `20261229090000_pet_care`, `20261230090000_pet_stays` and `20261231090000_pet_daycare` have not run on any live or development database.** The pet care developer reports that Ankit agreed to all of Pet Care on 2026-12-28. They only add tables and columns. `deploy.sh` makes a backup and then runs waiting migrations. Without the tables every Pet Care page shows an error
- The head should still look at the shared files: three relation lines in `core.prisma`, `backend/src/jobs/index.ts`, the files that register the module, and the Android part of the Vendor app
- Release 2 needs push messages to customers and SMS with own words from core. A vet has to confirm the needed vaccinations

## Log

- 2026-12-28, pet care developer: built daycare (step 10 of Release 2) with the migration `20261231090000_pet_daycare`, which adds one table and one column.
- 2026-12-28, pet care developer: Release 1 is merged. Built boarding (steps 7 to 9 of Release 2) with the migration `20261230090000_pet_stays`. Vaccinations now have a fixed code, because boarding checks them. After pulling, run `npx prisma generate` in `backend`.
- 2026-12-28, pet care developer: wrote the plan of Release 2 and its open questions. No code. It asks core for customer pushes and SMS, and keeps prepaid packs in the module while `core/subscriptions` is empty.
- 2026-12-28, pet care developer: steps 3 to 6 of Release 1: services, bookings, visits, walks, incidents, reviews, earnings, payments and settings, with all their screens. The tables did not change.
- 2026-12-26, pet care developer: step 2: the API, the pet pages, the partner registration and the admin approval. The module is now registered in the backend, both apps and the admin panel.
- 2026-12-26, pet care developer: wrote the contracts, tables, flows and money rules of Release 1. After pulling, run `npx prisma generate` in `backend`.
- 2026-12-26, pet care developer: recorded the answers and wrote the Release 1 plan. It can start without changes in `backend/src/core`.
- 2026-12-23, Ankit: created this file from the state of the code.

# M08: Pet Care & Animal Services

Owner: Dev 2 · Folder: `pet-care` · [Spec](../../modules/M08-pet-care.md)

**Status:** In progress. [Release 1](../../modules/M08-pet-care.md#release-1-plan) (vets, clinics, grooming, dog walking) is written on `feature/M08-pet-care`, not merged. It does not work with the real server until the migration runs. The other 11 features are not started.

## Done

- The five status flows of the PRD are approved, and the questions about pet food, insurance, paying and late cancelling are answered (2026-12-26, as the pet care developer reports)
- Contracts, 18 tables, the booking and walk flows, and the rules for bills and refunds
- Customer app: pets with health records and who may see them; finding and booking a vet, clinic or groomer; emergency clinics to call; extra charges to approve; dog walks with codes and a live map; paying, cancelling, reviews and reporting a problem
- Vendor app: registration and papers; services, prices, hours and closed days; answering, check-in, notes, vaccinations and bill; walks with codes, photos and tracking; cash; earnings. On Android it takes photos and papers with the camera or gallery and sends the place of a walk with the screen off
- Admin panel: figures, approval, bookings, walks, incident desk, reviews, partner payments, prices and rules, support
- A job each minute for the time limits
- Unit tests of the rules and of whole journeys (`backend/src/modules/pet-care/tests`). They use a stand-in for the database (`memory-db.ts`)
- Tried in a browser with that stand-in: a clinic visit and a dog walk from request to cash and review, a problem report, and the admin pages. The Vendor app also builds for Android

## In progress

- Nothing

## Next

- Run the migration once Ankit allows it, then try everything with the real database, on phones, with an online payment and with a walk outdoors
- An admin sets the walk prices. They are 0, so no walk is offered until then
- Push messages to customers. Until then they see news only while the app is open
- Photos and walk tracking for the Vendor app on iOS
- [Release 2](../../modules/M08-pet-care.md#release-2-plan): boarding, daycare, sitting and training. Planned in 8 steps, all questions answered
- Release 3 and 4: food, accessories, transport, photography, adoption, insurance and livestock. Not planned yet

## Blocked

- **The migration `20261229090000_pet_care` has not run on any database.** Ankit must allow it, because the live site uses the same one. `deploy.sh` runs waiting migrations, so do not merge this to `main` before he agrees. Without the tables every Pet Care page shows an error. If Fitness is merged first, its migration `20261228090000_fitness` runs before this one
- The head must review the shared files: two relation lines in `core.prisma`, `backend/src/jobs/index.ts`, the files that register the module, and the Android part of the Vendor app
- Release 2 needs push messages to customers and SMS with own words from core. A vet has to confirm the needed vaccinations

## Log

- 2026-12-28, pet care developer: wrote the plan of Release 2 and its open questions. No code. It asks core for customer pushes and SMS, and keeps prepaid packs in the module while `core/subscriptions` is empty.
- 2026-12-28, pet care developer: steps 3 to 6 of Release 1: services, bookings, visits, walks, incidents, reviews, earnings, payments and settings, with all their screens. The tables did not change.
- 2026-12-26, pet care developer: step 2: the API, the pet pages, the partner registration and the admin approval. The module is now registered in the backend, both apps and the admin panel.
- 2026-12-26, pet care developer: wrote the contracts, tables, flows and money rules of Release 1. After pulling, run `npx prisma generate` in `backend`.
- 2026-12-26, pet care developer: recorded the answers and wrote the Release 1 plan. It can start without changes in `backend/src/core`.
- 2026-12-23, Ankit: created this file from the state of the code.

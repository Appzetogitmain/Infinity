# M08: Pet Care & Animal Services

Owner: Dev 2 · Folder: `pet-care` · [Spec](../../modules/M08-pet-care.md)

**Status:** In progress. All 15 features are built. [Release 1](../../modules/M08-pet-care.md#release-1-plan) and everything after it are on `main`. The new look and the pet-free browsing wait on the branch `feature/M08-pet-care-look`; the server has to be deployed for the second one. [How to test it](../../modules/M08-pet-care-testing.md).

## Done

- The five status flows of the PRD are approved, and the questions about pet food, insurance, paying and late cancelling are answered (2026-12-26, as the pet care developer reports)
- Contracts, 18 tables, the booking and walk flows, and the rules for bills and refunds
- Customer app: pets with health records and who may see them; finding and booking a vet, clinic or groomer; emergency clinics to call; extra charges to approve; dog walks with codes and a live map; paying, cancelling, reviews and reporting a problem
- Vendor app: registration and papers; services, prices, hours and closed days; answering, check-in, notes, vaccinations and bill; walks with codes, photos and tracking; cash; earnings. On Android it takes photos and papers with the camera or gallery and sends the place of a walk with the screen off
- Admin panel: figures, approval, bookings, walks, incident desk, reviews, partner payments, prices and rules, support
- Boarding, in both apps and the admin panel: spaces with prices and needed vaccinations, a calendar, search by days, request and answer, online payment (week by week when long), check-in with code and photo, daily updates, emergency and vet bills, pickup by a listed person, late fee, review, and the missing updates for our team
- Daycare: booked day by day with the same steps as boarding. The first day is a trial, and only a passed one allows more days
- Packs of daycare days; sitting with visits, door code, keys, damage and another sitter; training with an assessment, a plan, lessons, skills and homework
- Food and accessories from several sellers, with allergy, size and date warnings, batches, returns and exchanges, and stopping a batch
- Pet transport with checked vehicles, codes, a live map, another vehicle, and bringing the pet back
- Photo sessions, adoption with review of every listing, insurance as a referral with consent, and visits of vets to farm animals that also work without a network
- The Customer app opens Pet Care with every service for everybody, after a design given on 2026-12-28 (teal, `Home.tsx` and `Services.tsx`), with a bar at the bottom (Home, Services, Bookings, Shop, Profile). The pet is asked for only when something is booked or bought, with four answers, and the booking goes on after it
- The Vendor app welcomes a new partner first, asks in two or three short steps with the answers of the sign-up filled in, and shows how far the approval is. Prices, fees and hours come after the approval
- A job each minute for the time limits
- Push messages to customers at each important step of every feature, also when a time limit ends something. All words are in `notices.ts`. They hold no names, addresses, codes, amounts or health details, and nobody is told what they did themselves
- Unit tests of the rules and of whole journeys (`backend/src/modules/pet-care/tests`). They use a stand-in for the database (`memory-db.ts`)
- Tried in a browser with that stand-in: a clinic visit and a dog walk from request to cash and review, a problem report, a boarding stay from request to review with an emergency and two vet bills, a daycare trial day, and the admin pages. The Vendor app also builds for Android
- Of the later features, every request form of the Customer app was sent there, the work pages of eight kinds of partners and all admin pages were opened, and the main steps were done. Photos, voice, the camera, a real database, a real payment and a phone were not part of it

## In progress

- Nothing

## Next

- Follow [the test guide](../../modules/M08-pet-care-testing.md) on phones, with an online payment, a walk and a trip outdoors. In a browser all 13 kinds of work were tried with the real database
- Try the push messages on a phone. They need the Firebase file of the Customer app (`google-services.json`, in Git since 2026-12-28) and the Firebase service account in the developer panel. Without them nothing is sent, and nothing else changes
- Reminders before a visit, a vaccination or an adoption follow-up. Only steps are told today
- Photos and tracking for the Vendor app on iOS
- The Pet Care words in the language lists of the Vendor app. Farm vets see English until then
- The open questions: helpline number, travel fee, lawyer for the insurance texts, how long adoption answers are kept

## Blocked

- The head should still look at the shared files: three relation lines in `core.prisma`, `backend/src/jobs/index.ts`, the files that register the module, and the Android part of the Vendor app
- SMS with own words is missing in core. A vet has to confirm the needed vaccinations
- An insurance contact shows as ₹0 in the push to the partner, and notes of a farm vet that were not sent are lost when the login ends (`storage.clear()`). Both are in shared code

## Log

- 2027-01-02, aman kuril: tested vet, walk, boarding and shop in the browser and through the API before going live, and fixed what was found; deployed the same day (`f06689c`). **A pet can no longer have two vet or groomer bookings, or two walks, at the same time** (`PET_BUSY`). Admins can end a visit, a walk or a stay that the partner never finished. Walkers have "Nobody is there" in the Vendor app, which keeps the visit fee. The phone of the owner is hidden after a cancelled walk. The first page of the Customer app shows today's walk before packs and training that run for weeks. Shop stock and offers were corrected.
- 2026-12-29, pet care testing: tried all 13 kinds of work in a browser with `infinity_dev`, from the sign-up to the refund, and fixed what was found. A shelter's corrected words are saved now. Shelters write the coat. The sign-up also offers pet sitting, photography and insurance, and Pet Care opens with those works chosen. An approved partner with missing papers is no longer told that it cannot be approved. A pet cannot have two stays on one day. Work begins at most 60 minutes before its time. No table changed. Photo sessions and farm visits were checked for the last rule only by unit tests. Rows named "TEST" stay in the database; the balance added to the test customer is still to be taken off.
- 2026-12-28, pet care developer: added demo data for Indore to `infinity_dev`, so to the live site too: 32 partners across all works, 13 shop products, and prices for walks and trips in Prices & Rules. The script is `backend/src/scripts/seed-pet-care.ts`; it only adds, and can be run again. All names end in "(Demo)" and belong to the test phone of the Vendor app. No clinic has an emergency phone, on purpose, so the emergency page stays empty. The shelter has no animals yet, because their photos must be uploaded to the server.
- 2026-12-28, pet care developer: new look of the Customer app, no pet needed to look around, and a shorter start for partners. `petId` is now optional in the searches of stays, shop products and photographers. No table changed. Most pictures are cut out of the design, and the pet care developer confirmed they may be used (`images/CREDITS.md`).
- 2026-12-28, pet care developer: customers get a push at each important step. No table, contract, app or core file changed. A new status needs its words in `notices.ts`; a test fails when the end of an order has none.
- 2026-12-28, pet care developer: built packs, sitting, training, shop, transport, photography, adoption, insurance and farm animals, with the migrations `20270101090000_pet_packs` and `20270102090000_pet_care_rest`, which only add. Each feature plugs in with one `<feature>.feature.ts`. After pulling, run `npx prisma generate` in `backend`.
- 2026-12-28, pet care developer: built daycare (step 10 of Release 2) with the migration `20261231090000_pet_daycare`, which adds one table and one column.
- 2026-12-28, pet care developer: Release 1 is merged. Built boarding (steps 7 to 9 of Release 2) with the migration `20261230090000_pet_stays`. Vaccinations now have a fixed code, because boarding checks them. After pulling, run `npx prisma generate` in `backend`.
- 2026-12-28, pet care developer: wrote the plan of Release 2 and its open questions. No code. It asks core for customer pushes and SMS, and keeps prepaid packs in the module while `core/subscriptions` is empty.
- 2026-12-28, pet care developer: steps 3 to 6 of Release 1: services, bookings, visits, walks, incidents, reviews, earnings, payments and settings, with all their screens. The tables did not change.
- 2026-12-26, pet care developer: step 2: the API, the pet pages, the partner registration and the admin approval. The module is now registered in the backend, both apps and the admin panel.
- 2026-12-26, pet care developer: wrote the contracts, tables, flows and money rules of Release 1. After pulling, run `npx prisma generate` in `backend`.
- 2026-12-26, pet care developer: recorded the answers and wrote the Release 1 plan. It can start without changes in `backend/src/core`.
- 2026-12-23, Ankit: created this file from the state of the code.

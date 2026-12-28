# Core and shared code

**Status:** In progress

## Done

- Order engine: create, read and change status, with history and duplicate protection
- Staff login for the admin and developer panels
- Phone login for customers, partners and drivers (`core/auth/accounts.ts`, `otp.ts`, `sms.ts`). Phones listed under Test phones in the developer panel log in with `123456`, without an SMS. So do the team's [test phones](../DATABASE.md) on a developer's PC. While OTP & Login → Default OTP is on, no SMS is sent and **every** phone logs in with `123456`, on the live server too.
- Driver applications with licence and insurance dates, approval for each service, and online status with location (`core/partners-kyc/drivers.ts`). No document upload.
- Online payments with Razorpay, a balance for customers and drivers, and withdrawals (`core/payments`). A module joins with `registerPayable`. See [decision 0004](../decisions/0004-payments-and-balance.md). Not tested with real Razorpay keys.
- Road distance, place search and nearby drivers (`core/location`, `core/dispatch/nearby.ts`). See [decision 0005](../decisions/0005-maps-and-places.md). Place search and addresses work with a real Google key. Road distance is still estimated, see Blocked.
- Partner sign-up (`core/partners-kyc/partners.*`, contracts in `shared/contracts/partners.ts`): a partner's details, private documents and one application for each service, under `/partner/signup`; admins review them under `/admin/partners`. The list of documents is editable and kept in `partner_settings`. Every view of an application or file is in the audit log.
- Categories: list, add and edit. The database table is now called `modules`.
- Module on/off switches
- Order sounds (`core/media/sounds.ts`): `GET /sounds/order` without login, and add, choose and delete under `/developer/order-sounds` (MP3, WAV, OGG or M4A, at most 1 MB). Saving needs `ENCRYPTION_KEY`; without it the built-in sound rings. Unit tests only.
- Asking delivery partners again (`core/dispatch/calls.ts`), kept in the API's memory: a restart forgets it, and it works with one API process only
- Booking (`core/booking`): opening hours, free times and a calendar in which one person or chair cannot be booked twice. Beauty is the first module that uses it. Unit tests only; its tables are in a migration that is not applied yet, see In progress.
- Audit log for staff actions
- Developer keys, stored encrypted in the database. Needs `ENCRYPTION_KEY`.

## In progress

- The payments, location and driver changes are on `feature/M01-taxi`. They need the head's review.
- Booking and the migrations `20261227100000_beauty` (11 new tables, nothing changed or removed) and `20261228100000_beauty_rooms` (adds `kind` to `beauty_chairs`) need the head's review. They are **not applied to any database**: make a backup and push it to `main` first.

## Next

- Raise the API limit of 120 requests a minute for each IP address, or count by account. Many phones can share one address on a mobile network.
- Notifications and the other empty core folders

## Blocked

- Notifications are not built
- Only staff can upload photos (`core/media/files.ts`). Drivers and customers cannot yet.
- Razorpay test keys are saved (2026-12-26). The webhook secret is still missing in the developer panel, so a payment is only booked when the app reports it

## Log

- 2026-12-26, shubhamjamliya: added partner sign-up with documents (`/partner/signup`, `/admin/partners`). Four new tables (`partner_profiles`, `partner_applications`, `partner_documents`, `partner_settings`), migration `20261228090000_partner_signup`, applied to `infinity_dev`. Pull and run `npx prisma generate`. Only the app asks for an approval: the Food and Grocery APIs do not check it, and a restaurant or store still needs its own approval. Needs the head's review.
- 2026-12-28, pet care developer: one more table in `pet-care.prisma` for daycare trials. The migration `20261231090000_pet_daycare` only adds, and has not run on any database.
- 2026-12-28, pet care developer: one relation line for boarding stays on `Order` in `core.prisma`, and 5 new tables in `pet-care.prisma`. The migration `20261230090000_pet_stays` only adds, and has not run on any database. No core code changed.
- 2026-12-28, pet care developer: a new job `pet-care.time-limits` in `backend/src/jobs/index.ts` runs each minute. It needs the tables of `20261229090000_pet_care`, which has not run on any database. No core code changed.
- 2026-12-28, rituRajsinghchouhan: migration `20261229100000_beauty_release_2` is written for Beauty and not applied. Only Beauty tables; the `Order` model has one more relation, without a column. The worker has a new job `beauty.sweep-sales`.
- 2026-12-28, rituRajsinghchouhan: migration `20261228100000_beauty_rooms` is written for Beauty and not applied. Only Beauty tables; `core/booking` did not change.
- 2026-12-26, pet care developer: two relation lines for Pet Care on `Order` in `core.prisma`, and 18 new tables in `pet-care.prisma`. The migration `20261229090000_pet_care` has not run on any database. No core code changed.
- 2026-12-26, rituRajsinghchouhan: added `core/booking` (hours, free times, calendar) with its tables, for every module that sells time. Migration `20261227100000_beauty` is not applied yet.
- 2026-12-26, ratneshranve: `20261229090000_fitness_release_2` on `feature/M07-fitness-release-2` adds 6 tables for Fitness and changes no other. **Not applied.** Needs Ankit's approval.
- 2026-12-26, ratneshranve: new tables for Fitness in `fitness.prisma`, two relation lines on `Order` in `core.prisma` and the job `fitness.sweep` (every minute), on `feature/M07-fitness`. The migration `20261228090000_fitness` only adds tables and is applied to `infinity_dev`. That database also has `20261228090000_partner_signup`, which is on no pushed branch: whoever made it should push it. Until both are on `main`, use `db:deploy`, because `db:migrate` may ask to reset; answer no. Run `npx prisma generate` after pulling. Needs the head's review.
- 2026-12-26, shubhamjamliya: the website sound is kept in `app_settings` (`LANDING_SOUND`), with no database change: `/developer/landing-sound` to set, switch and delete it, and the open `GET /sounds/landing` that the website asks every 30 seconds (`core/media/sounds.ts`). Up to 5 MB.
- 2026-12-25, shubhamjamliya: added push notifications (`core/notifications/push.ts`, `PUT /accounts/push-device`, table `push_devices`, migration `20261227090000_push_devices`, not yet applied). They send with the Firebase service account of the developer panel; Google accepted it in a validate-only test. Food, Grocery and Mobility call them for new orders and requests.
- 2026-12-25, Ankit: Default OTP is switched off in `infinity_dev`, which the live site uses. Leave it off, and use Test phones in the developer panel for tests.
- 2026-12-25, shubhamjamliya: new order sounds API and rider support for Food and Grocery. Run `npx prisma generate` after pulling. The migration `20261226109000_grocery_riders` (adds `driver_id` and `rider_pay_paise` to `grocery_orders`) was applied to `infinity_dev` the same day. `uploadSingle` also takes `audio`. Live servers need the storage volume for the sound files, as for photos. Needs the head's review.
- 2026-12-25, shubhamjamliya: the backend now follows OTP & Login → Default OTP (`core/auth/sms.ts`, `otp.ts`), so login works without SMS India Hub until its keys are given. The switch is on in `infinity_dev`. While it is on, anyone can open any customer, partner or driver account with `123456`, so switch it off before real users. Staff logins are not affected. The live server needs a deploy with `DEV_ENCRYPTION_KEY` set. Needs the head's review.
- 2026-12-25, Aman: `core/location/route.ts` also gives the points of the road, and `core/dispatch/nearby.ts` can list the vehicles near a place. Needs the head's review.
- 2026-12-24, Ankit: one fixed test phone for each app, in `core/auth/sms.ts`. Test phones now have no limit on codes and store nothing. `TEST_PHONES` in `deploy/.env` turns numbers on for the live server, because the keys of the developer panel are off there. Not deployed. Rule: nobody creates another database, see [Database rules](../DATABASE.md).
- 2026-12-24, shubhamjamliya: new contracts for the Food and Grocery admin pages in `shared/contracts/food` and `shared/contracts/grocery`, and seven migrations that only add, applied to `infinity_dev`, which the live site uses too (`20261226100000` to `20261226108000`, listed in the Food and Grocery logs). They were applied before the new rule to ask Ankit first was known on this branch. Pull before you run `prisma migrate`, or Prisma will not know them. Needs the head's review.
- 2026-12-24, ajaypanchal761: the Google Maps key can also stand in `backend/.env` as `GOOGLE_MAPS_SERVER_API_KEY`. A key saved in the developer panel goes first. Without Redis on your PC every place request takes about 6 seconds, so run `docker compose up -d redis`. Changes `core/location`: needs the head's review.
- 2026-12-24, Aman: the backend now follows OTP & Login → Test phones of the developer panel. Until now only the page existed. It works on the live server after a deploy and needs no new app. The limits on the same page still do nothing. Switch Test phones off before real customers use the apps. Needs the head's review.
- 2026-12-24, Ankit: the admin database test now switches Laundry off instead of Food, because the Food tests run at the same time and failed now and then. When Laundry gets database tests, give this test its own database.
- 2026-12-24, shubhamjamliya: migration `20261224220000_staff_roles` is applied to the development database. `requireModuleAccess` exists but is attached to no route, so a role limits nothing yet.
- 2026-12-24, shubhamjamliya: staff accounts and roles added in `backend/src/core/staff` (API at `/api/v1/admin/staff`, contract `shared/contracts/staff.ts`, screen `AdminUsersPage` in `frontend/src/admin/staff`). A role lists the modules and page groups its holders may open; an admin without a role is an Owner, opens everything and is the only one who manages admins and roles. Migration `20261224220000_staff_roles` (`staff_roles`, `staff_role_assignments`) is written but **not applied**. `requireModuleAccess(moduleId)` is not attached to any route yet and no module page shows the screen yet, so roles limit nothing so far. Needs the head's review.
- 2026-12-24, shubhamjamliya: migration `20261224190000_support` (`support_tickets`, `support_messages`) is applied to the development database. The admin screen is in `frontend/src/admin/support`; no module page shows it yet.
- 2026-12-24, shubhamjamliya: shared help and support added in `backend/src/core/support` (tables in `support.prisma`, contracts in `shared/contracts/support.ts`): tickets, enquiries, complaints and order help are one table told apart by `kind`, with a conversation. The apps use `/api/v1/support/tickets` (own tickets only) and the contact form `POST /api/v1/support/enquiries` (no login, 5 an hour per address); staff use `/api/v1/admin/support`. The admin screen is `SupportTickets` in `frontend/src/admin/support`; **no module page uses it yet and no app screen exists**. Only unit tests; the migration `20261224190000_support` is written but **not applied to any database**. A customer has no way to upload a photo yet (uploads are for staff only). Needs the head's review.
- 2026-12-24, shubhamjamliya: file storage added in `backend/src/core/media/files.ts`. Photos are kept in `backend/storage` (not in Git; set `STORAGE_ROOT` to move it) and served without login at `/api/v1/files/public/…`; an admin uploads with `POST /api/v1/files`. The database stores the path `/files/public/…` and each app puts the API address in front (`fileUrl` in `shared/contracts/files.ts`), so photo fields now accept an https link or such a path. Needs the head's review. **The live server has no storage folder yet**: it needs a volume for `STORAGE_ROOT` before a deploy, and the files copied there.
- 2026-12-24, Aman: `npm test` no longer fails now and then in the Food tests. The admin test switched Food off while they ran; it now uses Laundry, which is not built. When Laundry gets tests, choose another module there.
- 2026-12-24, Aman: added payments, balances, withdrawals, road distance, place search and driver approval for each service. Everyone who uses drivers gets new fields in `driverSchema`. Run `npx prisma generate` after pulling.
- 2026-12-24, shubhamjamliya: the delivery address contract moved to `shared/contracts/addresses.ts`. Food exports it as before, so nothing else changes. Needs the head's review.

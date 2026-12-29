# Core and shared code

**Status:** In progress

## Done

- Order engine: create, read and change status, with history and duplicate protection
- Staff login for the admin and developer panels
- Phone login for customers, partners and drivers (`core/auth/accounts.ts`, `otp.ts`, `sms.ts`). Phones listed under Test phones in the developer panel log in with `123456`, without an SMS. So do the team's [test phones](../DATABASE.md) on a developer's PC. While OTP & Login → Default OTP is on, no SMS is sent and **every** phone logs in with `123456`, on the live server too.
- Driver applications with licence and insurance dates, approval for each service, and online status with location (`core/partners-kyc/drivers.ts`). No document upload. The admin driver list returns up to 500 captains, without pages.
- Online payments with Razorpay, a balance for customers and drivers, and withdrawals (`core/payments`). A module joins with `registerPayable`. See [decision 0004](../decisions/0004-payments-and-balance.md). Not tested with real Razorpay keys.
- A customer has one wallet for every module (the sum of `wallet_entries`). Admins list all customer wallets with `GET /admin/wallets` and add or take money with `/admin/wallets/:id/adjustments`. Needs the head's review.
- Road distance, place search and nearby drivers (`core/location`, `core/dispatch/nearby.ts`). See [decision 0005](../decisions/0005-maps-and-places.md). Place search and addresses work with a real Google key. Road distance is still estimated, see Blocked.
- Partner sign-up (`core/partners-kyc/partners.*`, contracts in `shared/contracts/partners.ts`): a partner's details, private documents and one application for each service, under `/partner/signup`; admins review them under `/admin/partners`. The list of documents is editable and kept in `partner_settings`. Every view of an application or file is in the audit log.
- Categories: list, add and edit. The database table is now called `modules`.
- Module on/off switches
- Order sounds (`core/media/sounds.ts`): `GET /sounds/order` without login, and add, choose and delete under `/developer/order-sounds` (MP3, WAV, OGG or M4A, at most 1 MB). Saving needs `ENCRYPTION_KEY`; without it the built-in sound rings. Unit tests only.
- Asking delivery partners again (`core/dispatch/calls.ts`), kept in the API's memory: a restart forgets it, and it works with one API process only
- Booking (`core/booking`): opening hours, free times and a calendar in which one person or chair cannot be booked twice. Beauty is the first module that uses it. Unit tests only; its tables are in a migration that is not applied yet, see In progress.
- Audit log for staff actions
- Overall report for the admin (`/admin/reports/overall`): orders, completed, cancelled and sales of each module, by day. Needs the head's review.
- Customers for the admin (`core/customers`, `/admin/customers`): search, filters by joining and order day, sorting, amount spent on delivered or completed orders in all modules, block and unblock. Needs the head's review.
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

- 2026-12-29, warehousing developer: 13 more tables in `warehousing.prisma`, with the migration `20270108090000_warehousing_release_2`. It only adds, and has not run on `infinity_dev`. Money for storage invoices goes to the partner with `postEntry` (`warehousing.invoice`). Needs the head's review.
- 2026-12-29, warehousing developer: partners can pay for an order (`/payments`, `/payments/wallet`, `/payments/confirm`) and read their balance (`GET /wallet`), for the deposit of a storage contract. They still cannot withdraw. 21 new tables in `warehousing.prisma` and three relation lines on `Order`. The migration `20270107090000_warehousing` only adds, and has not run on any database. New job `warehousing.sweep`. Needs the head's review.
- 2026-12-29, shubhamjamliya: ways to pay are switched in one place (`core/settings/payment-modes.ts`, public `GET /payment-modes`). A new checkout must call `assertPaymentChoice` or `assertPaymentMode` when it takes an order. Needs the head's review.
- 2026-12-29, ratneshranve: Laundry (`feature/M12-laundry`): new `laundry.prisma` with 26 tables, two relation lines on `Order` (`laundry`, `laundryPlan`), `laundry` in `deliveryServices` (captains switch it on themselves), and the job `laundry.sweep`. The migration `20270107090000_laundry` only creates tables and is **not applied to any database**. Needs the head's review.
- 2026-12-29, shubhamjamliya: `shared/contracts/mobility`: a fare can have `rule.outstation.commission` (optional). Without it the ride commission is kept. Needs the head's review.
- 2026-12-29, shubhamjamliya: what a captain earns for a delivery is one rule for every module (`getCaptainPay()` in `core/settings/captain-pay.ts`, `GET`/`PUT /admin/captain-pay`, `shared/contracts/captain-pay.ts`, kept in `app_settings`). A new delivery service must use it. Until it is saved, each module uses its own settings. Needs the head's review.
- 2026-12-29, shubhamjamliya: Business Setup keeps five logos (brand, user app, restaurant & partner, captain, favicon). Public `GET /brand` gives all five, each falling back to the brand logo (`logosToShow` in `shared/contracts/business.ts`). Core and shared changes need the head's review.
- 2026-12-29, shubhamjamliya: Brand & Contact is merged into Business Setup (`/admin/business-setup`; `/admin/brand-contact` is gone). New public `GET /brand` gives only the saved logo. Core and shared changes need the head's review.
- 2026-12-29, shubhamjamliya: `shared/contracts/grocery`: cart takes `couponCode`, the bill has discount and cashback fields, new `/grocery/campaigns`. Wallet entries of kind `cashback` are booked by Grocery on delivery.
- 2026-12-29, shubhamjamliya: Business Setup and Brand & Contact are now one for the whole platform (`/admin/business-setup`, `/admin/brand-contact`, `shared/contracts/business.ts`), kept in `app_settings`, so they need `ENCRYPTION_KEY`. Nothing had been saved before, so nothing was moved. Needs the head's review; not deployed.
- 2026-12-29, pet care testing: a database transaction may take 20 seconds instead of 5 (`src/config/database.ts`), because slow internet on a PC ended some of them halfway. On the server they are far shorter.
- 2026-12-29, pet care testing: approving a sign-up in the admin panel needs an answer to every paper first (`papersFirst` in `decideApplication`, code `DOCUMENTS_NOT_CHECKED`), for every service. The one approval of Fitness is unchanged: it calls the function without it. Needs the head's look. The integration test was changed too and runs on GitHub.
- 2026-12-29, harsh: B2B has 13 new tables in `b2b.prisma` and one relation line on `Order`, `b2b`. The migration `20270107090000_b2b` only adds, and has not run on any database. The worker has a new job, `b2b.sweep`. Nothing in `src/core` changed. **Needs the head's review.**
- 2026-12-28, shubhamjamliya: one wallet for all services: Food can be paid from it (refunded to it on cancel), and admins have a list of all customer wallets (`GET /admin/wallets`). Core and shared changes need the head's review; not deployed.
- 2026-12-28, rituRajsinghchouhan: `onlineDriversNear` takes every delivery job of the contract, so also `beauty`.
- 2026-12-28, shubhamjamliya (approved by them; **needs the head's review**): admins can hide a module from customers (`GET`/`PATCH /admin/modules`, Owners only to change; public `GET /modules` lists what the apps show). It is saved as a `shown:<module>` row of `module_settings`, so no migration. The developer's switch still turns the module's API off; the admin's does not.
- 2026-12-28, pet care developer: 45 new tables in `pet-care.prisma` for the rest of Pet Care, and their relation lines in `core.prisma`. The migrations `20270101090000_pet_packs` and `20270102090000_pet_care_rest` only add, and have not run on any database. No core code changed.
- 2026-12-28, ratneshranve: 23 more Fitness tables in `fitness.prisma` (releases 2 and 3) and one more relation line on `Order`, `fitnessPackage`. Migrations `20261229090000_fitness_release_2` and `20261230090000_fitness_services` are applied to `infinity_dev` and not on `main` yet. Nothing in `src/core` changed.
- 2026-12-28, ratneshranve: `pushNotice` in `core/notifications/push.ts` sends an ordinary notification to customers, for every module, and `PUT /accounts/push-device` now takes customers too. New migration `20261229090000_fitness_closures`: one table and five columns, only in Fitness tables. Applied to `infinity_dev` the same day.
- 2026-12-28, shubhamjamliya: captains choose their jobs (`PUT /driver/jobs`); the admin route `PUT /admin/drivers/:id/services` is removed. `readyDriver` and `onlineDriversNear` check the job, also for Food and Grocery. `driverSchema` has a new field `deliveries`. Data migration `20261231100000_captain_jobs` gives existing captains Food and Grocery delivery: **not applied**, and without it they get no delivery requests on the new backend. Needs the head's review.
- 2026-12-28, shubhamjamliya: added the admin API for platform customers, `core/customers` (`/admin/customers`: list, detail with orders of all modules, block and unblock), contract `shared/contracts/customers.ts`. No database change. Its database test has run only on GitHub, if at all. Needs the head's review.
- 2026-12-28, pet care developer: one more table in `pet-care.prisma` for daycare trials. The migration `20261231090000_pet_daycare` only adds, and has not run on any database.
- 2026-12-28, pet care developer: one relation line for boarding stays on `Order` in `core.prisma`, and 5 new tables in `pet-care.prisma`. The migration `20261230090000_pet_stays` only adds, and has not run on any database. No core code changed.
- 2026-12-28, pet care developer: a new job `pet-care.time-limits` in `backend/src/jobs/index.ts` runs each minute. It needs the tables of `20261229090000_pet_care`, which has not run on any database. No core code changed.

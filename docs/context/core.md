# Core and shared code

**Status:** In progress

## Done

- Order engine: create, read and change status, with history and duplicate protection
- Staff login for the admin and developer panels
- Phone login for customers, partners and drivers (`core/auth/accounts.ts`, `otp.ts`, `sms.ts`). Phones listed under Test phones in the developer panel log in with `123456`, without an SMS. So do the team's [test phones](../DATABASE.md) on a developer's PC. While OTP & Login → Default OTP is on, no SMS is sent and **every** phone logs in with `123456`, on the live server too.
- Driver applications with licence and insurance dates, approval for each service, and online status with location (`core/partners-kyc/drivers.ts`). No document upload. The admin driver list returns up to 500 captains, without pages.
- Online payments with Razorpay, a balance for customers and drivers, and withdrawals (`core/payments`). A module joins with `registerPayable`. See [decision 0004](../decisions/0004-payments-and-balance.md). Not tested with real Razorpay keys.
- A customer has one wallet for every module (the sum of `wallet_entries`). Admins list all customer wallets with `GET /admin/wallets` and add or take money with `/admin/wallets/:id/adjustments`. Needs the head's review.
- A captain has one wallet for every job (`core/payments/captain-wallet.ts`): deliveries book into it, `/admin/captain-wallets` lists it and takes cash in, and the cash limit stops new jobs in `readyDriver` and `core/dispatch/nearby.ts`. Needs the head's review. The migration `20270107090000_captain_wallet` only adds rows and runs at the next deploy.
- Road distance, place search and nearby drivers (`core/location`, `core/dispatch/nearby.ts`). See [decision 0005](../decisions/0005-maps-and-places.md). Place search and addresses work with a real Google key. Road distance is still estimated, see Blocked.
- Partner sign-up (`core/partners-kyc/partners.*`, contracts in `shared/contracts/partners.ts`): a partner's details, private documents and one application for each service, under `/partner/signup`; admins review them under `/admin/partners`. The list of documents is editable and kept in `partner_settings`. Every view of an application or file is in the audit log.
- Categories: list, add and edit. The database table is now called `modules`.
- Module on/off switches
- Order sounds (`core/media/sounds.ts`): `GET /sounds/order` without login, and add, choose and delete under `/developer/order-sounds` (MP3, WAV, OGG or M4A, at most 1 MB). Saving needs `ENCRYPTION_KEY`; without it the built-in sound rings. Unit tests only.
- Asking delivery partners again (`core/dispatch/calls.ts`), kept in the API's memory: a restart forgets it, and it works with one API process only
- Booking (`core/booking`): opening hours, free times and a calendar in which one person or chair cannot be booked twice. Beauty is the first module that uses it. Unit tests only; its tables are in a migration that is not applied yet, see In progress.
- Module admins: an admin with a role reaches only the modules of that role, never Global. `requireStaff('admin')` checks every request (`core/staff/staff.gate.ts`), and `staff.reach.ts` lists what is open; everything else answers 403. **For all developers:** keep a module's admin routes under `/<module>/admin`, add a new shared route to `staff.reach.ts` if module pages need it, and close there any Global page kept in a module's routes. Needs the head's review.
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

- 2026-12-30, shubhamjamliya: module admins are enforced on the server (`core/staff/staff.gate.ts`, `staff.reach.ts`); `requireModuleAccess` is gone, and `PUT /admin/partners/document-lists` lets a module admin change only their own list. Not deployed.
- 2026-12-30, shubhamjamliya: `shared/contracts/food/order-desk.ts` has `foodTopsSchema`, `profitQuerySchema`, `foodProfitSchema`, `trendsQuerySchema` and `foodTrendsSchema`, for the Food dashboard. Nothing else in `shared` and nothing in the database changed.
- 2026-12-30, for shubhamjamliya: Beauty: two new tables and some columns in its own tables (`20270113090000_beauty_admin_money`), and the new contracts `admin.ts` and `coupons.ts`. The migration only adds. Nothing in `src/core` changed. **Needs the head's review.**
- 2026-12-30, for shubhamjamliya: Healthcare: two new tables and some columns in its own tables (`20270114090000_healthcare_admin_money`), and the new contracts `admin.ts` and `coupons.ts`. The migration only adds. Nothing in `src/core` changed. **Needs the head's review.**
- 2026-12-30, rituRajsinghchouhan: Healthcare: 2 new tables and one column in its own tables (`20270111090000_healthcare_chat_ambulances`), not run on any database. `HEALTHCARE_RECORDS_ENABLED` now also switches the chat consultation. New shared page `shared/mobile-ui/ChatRoom.tsx`.
- 2026-12-29, rituRajsinghchouhan: Healthcare: 4 new tables and some columns in its own tables (`20270110090000_healthcare_online_home_checkup_records`), not run on any database. New package `agora-token`. New keys in `app_settings`: `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `HEALTHCARE_RECORDS_ENABLED`. New `shared/mobile-ui/CallRoom.tsx`, which needs `react-native-agora` in the app that uses it.
- 2026-12-29, rituRajsinghchouhan: Healthcare: new `healthcare.prisma` with 5 tables, one relation line on `Order` (`health`) and the job `healthcare.sweep`. The migration `20270109090000_healthcare` only adds, and has not run on any database. Nothing in `src/core` changed. Needs the head's review.
- 2026-12-29, shubhamjamliya: one captain wallet for every job, with a cash limit and a smallest withdrawal that an admin sets. Run the migration `20270107090000_captain_wallet` with the next deploy.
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

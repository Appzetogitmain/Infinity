# Core and shared code

**Status:** In progress

## Done

- Order engine: create, read and change status, with history and duplicate protection
- Staff login for the admin and developer panels
- Phone login for customers, partners and drivers (`core/auth/accounts.ts`, `otp.ts`, `sms.ts`)
- Driver applications with licence and insurance dates, approval for each service, and online status with location (`core/partners-kyc/drivers.ts`). No document upload.
- Online payments with Razorpay, a balance for customers and drivers, and withdrawals (`core/payments`). A module joins with `registerPayable`. See [decision 0004](../decisions/0004-payments-and-balance.md). Not tested with real Razorpay keys.
- Road distance, place search and nearby drivers (`core/location`, `core/dispatch/nearby.ts`). See [decision 0005](../decisions/0005-maps-and-places.md). Not tested with a real Google key.
- Categories: list, add and edit. The database table is now called `modules`.
- Module on/off switches
- Audit log for staff actions
- Developer keys, stored encrypted in the database. Needs `ENCRYPTION_KEY`.

## In progress

- The payments, location and driver changes are on `feature/M01-taxi`. They need the head's review.

## Next

- Apply the migration `20261224160000_mobility_and_payments` to the development database, after the team agrees. It is not applied yet.
- Raise the API limit of 120 requests a minute for each IP address, or count by account. Many phones can share one address on a mobile network.
- File storage in `core/media`, notifications, booking and the other empty core folders

## Blocked

- Notifications and file storage are not built
- Online payment needs Razorpay keys and the webhook secret in the developer panel, and place search needs a Google Maps server key

## Log

- 2026-12-24, Aman: `npm test` no longer fails now and then in the Food tests. The admin test switched Food off while they ran; it now uses Laundry, which is not built. When Laundry gets tests, choose another module there.
- 2026-12-24, Aman: added payments, balances, withdrawals, road distance, place search and driver approval for each service. Everyone who uses drivers gets new fields in `driverSchema`. Run `npx prisma generate` after pulling.
- 2026-12-24, shubhamjamliya: the delivery address contract moved to `shared/contracts/addresses.ts`. Food exports it as before, so nothing else changes. Needs the head's review.
- 2026-12-24, shubhamjamliya: phone login is now on `main`, with the migration already in the development database. `feature/customer-login` overlaps with it, so do not merge that branch without agreeing which one to keep.
- 2026-12-24, Ankit: noted the unmerged customer login. Do not apply its migration to the development database.
- 2026-12-23, Ankit: changed the shared colours from teal to the purple of the Customer app. This also changes the Vendor app and the web panels.
- 2026-12-23, Ankit: created this file from the state of the code.

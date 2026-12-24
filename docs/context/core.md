# Core and shared code

**Status:** In progress

## Done

- Order engine: create, read and change status, with history and duplicate protection
- Staff login for the admin and developer panels
- Phone login for customers, partners and drivers (`core/auth/accounts.ts`, `otp.ts`, `sms.ts`)
- Driver applications, approval and online status (`core/partners-kyc/drivers.ts`). No document upload.
- Categories: list, add and edit. The database table is now called `modules`.
- Module on/off switches
- Audit log for staff actions
- Developer keys, stored encrypted in the database. Needs `ENCRYPTION_KEY`.

## In progress

- Nothing

## Next

- Payments, partner KYC documents, location, dispatch, booking, notifications and the other empty core folders

## Blocked

- Payments, notifications and location are not built

## Log

- 2026-12-24, shubhamjamliya: the delivery address contract moved to `shared/contracts/addresses.ts`. Food exports it as before, so nothing else changes. Needs the head's review.
- 2026-12-24, shubhamjamliya: phone login is now on `main`, with the migration already in the development database. `feature/customer-login` overlaps with it, so do not merge that branch without agreeing which one to keep.
- 2026-12-24, Ankit: noted the unmerged customer login. Do not apply its migration to the development database.
- 2026-12-23, Ankit: changed the shared colours from teal to the purple of the Customer app. This also changes the Vendor app and the web panels.
- 2026-12-23, Ankit: created this file from the state of the code.

# Core and shared code

**Status:** In progress

## Done

- Order engine: create, read and change status, with history and duplicate protection
- Staff login for the admin and developer panels
- Categories: list, add and edit. The database table is now called `modules`.
- Module on/off switches
- Audit log for staff actions
- Developer keys, stored encrypted in the database. Needs `ENCRYPTION_KEY`.

## In progress

- Customer login with OTP, on branch `feature/customer-login`. Not merged: it overlaps with the accounts and OTP tables already in the development database, whose code is not pushed yet. Agree on one version first.

## Next

- Customer and partner login with OTP. The Customer app is waiting for it.
- Payments, partner KYC, location, dispatch, booking, notifications and the other empty core folders

## Blocked

- No business module can take real orders until customer login exists

## Log

- 2026-12-24, Ankit: noted the unmerged customer login. Do not apply its migration to the development database.
- 2026-12-23, Ankit: changed the shared colours from teal to the purple of the Customer app. This also changes the Vendor app and the web panels.
- 2026-12-23, Ankit: created this file from the state of the code.

# M12: Laundry & Lifestyle

Owner: Dev 2 · Folder: `laundry` · [Spec](../../modules/M12-laundry.md) · [Status list](../../modules/LAUNDRY_IMPLEMENTATION_STATUS.md) · [Open tests](../../modules/LAUNDRY_PENDING_TESTS.md)

**Status:** In progress. Built in all four panels on `feature/M12-laundry`. Not on `main`, its tables are in no database, not deployed.

## Done

- API, tables and the job `laundry.sweep`, with tests for every scenario of the operating guide
- Customer app, Vendor app, Captain app and admin panel. Clicked through in a browser with the real API and an in-memory database

## In progress

- Pull request, so GitHub runs the tests with PostgreSQL

## Next

- Apply the migration `20270107090000_laundry` to `infinity_dev` after a backup, then `node scripts/with-db.mjs tsx src/modules/laundry/seed.ts` in `backend` for three sample shops. Without the tables the Laundry pages show an error
- An admin saves the real fees and commissions under Laundry > Settings. Until then the sample values of the guide count
- Try it on phones and with Razorpay test keys

## Blocked

- The business has to decide fees, what a late express order costs the shop, and how long photos and measurements are kept

## Log

- 2026-12-29, Ankit: merged into `main`. The counter sale test failed on GitHub only because the clock of Prisma was 6 ms ahead of the sweep; the tests wait 0.1 second before each sweep now. The payout code did not change.
- 2026-12-29, ratneshranve: `npm run dev` of the backend stopped at the start on this branch, because the Laundry contracts used `export *`. They name everything now, and a test keeps it so.
- 2026-12-29, ratneshranve: built the module after the operating guide of the business: 26 tables, API, three apps and admin panel. Captains get a new kind of job, `laundry`, with two journeys for one order. Nothing of other modules behaves differently.
- 2026-12-23, Ankit: created this file from the state of the code.

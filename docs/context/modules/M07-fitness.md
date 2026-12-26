# M07: Fitness & Sports

Owner: Dev 4 · Folder: `fitness` · [Spec](../../modules/M07-fitness.md)

**Status:** In progress. Release 1 is written on `feature/M07-fitness`, but never ran against a database.

## Done

- Nothing is finished until the migration is applied and the database test has passed

## In progress

- Release 1: gyms and studios, memberships, day passes and group classes with a waitlist. API, Vendor app, Customer app and admin pages. How it works: [the spec](../../modules/M07-fitness.md#what-is-built).
- Checked: types, lint, unit tests and builds of all four projects. Most screens were seen in a browser with made-up answers. Not tried: a real database, a real payment, a phone.

## Next

- Merge to `main`, then make a backup and apply `20261228090000_fitness` (Ankit approved it on 2026-12-26, as ratneshranve reports). **Do not deploy this code before the migration**: the Fitness API needs its tables
- Let GitHub run `tests/fitness.int.test.ts`, the first run on a real database
- Tell customers by push when a place on the waitlist opens. Today they only see it in the app
- A QR code that the partner scans. Today the customer reads out a 6-digit code
- Online yoga, entry without internet, upgrading a plan, choosing a machine in Pilates, penalties for missed classes
- Uploading photos and documents in the Vendor app. A photo is a link for now

## Blocked

- The PM must approve the two status flows and the rules for refunds
- 1 [open question](../../modules/OPEN_QUESTIONS.md), about progress data. It stops only release 3
- Online payment needs the Razorpay keys, and the waitlist needs the worker with Redis ([core](../core.md))

## Log

- 2026-12-26, ratneshranve: wrote release 1 in all four projects. New tables only, in `fitness.prisma`, with two relation lines in `core.prisma` and one job in `src/jobs`. Booking and membership logic is in the module, because `core/booking` and `core/subscriptions` are empty: Beauty and Healthcare will need the same, so the head may want to move it. The migration is **not applied to any database**.
- 2026-12-23, Ankit: created this file from the state of the code.

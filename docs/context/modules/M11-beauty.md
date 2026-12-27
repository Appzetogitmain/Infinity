# M11: Beauty, Salon & Spa

Owner: Dev 4 · Folder: `beauty` · [Spec](../../modules/M11-beauty.md)

**Status:** In progress

The first release is hair, skin, nails and grooming at the salon (F01, F02, F06, F07). It is written, but no part of it has run against a real database yet.

## Done

- Nothing that was tried with the real server

## In progress

Written, with type check, lint, unit tests and builds passing:

- API under `/api/v1/beauty`: salons, services, staff and chairs, free times, visits, moving and cancelling, bill, free repair, reviews, saved salons, the partner side (`/partner`) and the admin side (`/admin`). It uses the new `core/booking`
- Customer app: find a salon, choose services and a person, book, pay online or at the salon, move, cancel, free repair, review
- Vendor app: register a salon, answer visits, calendar, walk-ins, services, team and chairs, patch tests and safety checks, bill, sales by day, close a day, more than one branch
- Admin panel: dashboard, visits, salons with approval and commission, settings
- The main screens of all three were opened in a browser with stand-in API answers. The registration form, the free repair page, online payment and the salon's move were not tried

## Next

- Review and apply the migration `20261227100000_beauty`: backup first, and push it to `main` first
- Run `tests/beauty.int.test.ts` on GitHub. It has never been run
- Try a whole visit with two test phones, then an online payment and a refund
- Photo upload for partners: photos are links now
- A Withdraw page for salon owners: they only see their balance
- Later releases: bridal, home visits, packages and membership, products, laser, academy

## Blocked

- 2 [open questions](../../modules/OPEN_QUESTIONS.md) need answers. The first release does not depend on them
- The brief has no main flow. The PM must confirm the one that is built
- Online payment needs Razorpay keys in the developer panel

## Log

- 2026-12-26, rituRajsinghchouhan: wrote the first release: API, Customer app, Vendor app and admin pages. The migration is not applied, so the apps get errors from the server until it is.
- 2026-12-23, Ankit: created this file from the state of the code.

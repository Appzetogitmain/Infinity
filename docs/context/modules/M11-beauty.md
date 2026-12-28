# M11: Beauty, Salon & Spa

Owner: Dev 4 · Folder: `beauty` · [Spec](../../modules/M11-beauty.md)

**Status:** In progress

All 15 features are written. Release 1 (visits at the salon) is on `main`, and its tests passed on GitHub with a temporary database. Release 2 (bridal, home visits, packages and memberships, products, laser, courses) is new: its integration tests have not run yet. Neither release was tried on the real server.

## Done

- Release 1 on `main` (F01 to F07 and F10): API, Customer app, Vendor app and admin pages, with `tests/beauty.int.test.ts` passing on GitHub

## In progress

Release 2, with type check, lint, unit tests and builds passing. The main screens were opened in a browser with stand-in API answers only.

- Bridal (F08): the salon sets an advance and the days until cancelling is free (`advanceBps`, `freeCancelDays`, for any service). Bookable 365 days ahead (admin setting)
- Home visits (F09): the salon sets travel charge, distance and travel time. One person does everything, no chair is taken, and the way is kept free in the calendar. No commission on the travel charge
- Packages and memberships (F11, F15): `sales.service.ts`. Each visit of a plan is a row in `beauty_sessions` with its share of the price. The salon gets it when the visit is done, or after the last day
- Products (F12): stock, ordered in the app, collected and paid at the salon or online before
- Laser (F13): only with a licence that an admin approved and that is valid on the day, a room, a person with a qualification and a patch test. Not for children, not at home
- Courses (F14): seats, dates, and full price back until the days the salon sets
- Packages, products and courses are orders of their own (`sale.flow.ts`), next to the visits (`beauty.flow.ts`)

## Next

- Push release 2 and read the result of `tests/beauty.int.test.ts` on GitHub
- Review and apply the migrations `20261227100000_beauty`, `20261228100000_beauty_rooms` and `20261229100000_beauty_release_2`: backup first
- Try with two test phones: a visit, an advance, a package with a refund, a product, and an online payment
- A push message when a product is ready: the customer only sees it in the app
- Photo upload for partners: photos and the licence are links now
- A Withdraw page for salon owners: they only see their balance

## Blocked

- The brief has no main flow. The PM must confirm the one that is built
- Is a late-cancelled visit of a package lost? Now it is when a late fee is set in the admin settings, otherwise the package gets it back
- Home visit: when nobody opens after the salon set "On the way", it can only cancel with a full refund. The approved flow has no other step
- Online payment needs Razorpay keys in the developer panel

## Log

- 2026-12-28, rituRajsinghchouhan: added release 2: bridal, home visits, packages, memberships, products, laser and courses. New migration `20261229100000_beauty_release_2` (new tables and columns, `chair_id` of a visit may be empty), not applied. Run `npx prisma generate` after pulling.
- 2026-12-28, rituRajsinghchouhan: added makeup, spa and hair treatment, rooms next to chairs, and women's and men's services. New migration `20261228100000_beauty_rooms` (one column), not applied. Run `npx prisma generate` after pulling.
- 2026-12-26, rituRajsinghchouhan: wrote the first release: API, Customer app, Vendor app and admin pages. The migration is not applied, so the apps get errors from the server until it is.
- 2026-12-23, Ankit: created this file from the state of the code.

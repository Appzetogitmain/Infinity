# M12: Laundry & Lifestyle

Owner: Dev 2 · Folder: `laundry` · [Spec](../../modules/M12-laundry.md) · [Status list](../../modules/LAUNDRY_IMPLEMENTATION_STATUS.md) · [Open tests](../../modules/LAUNDRY_PENDING_TESTS.md)

**Status:** In progress. On `main`, and the live server has its API and tables. The live server does not have the prices per bag and the new look yet.

## Done

- API, tables and the job `laundry.sweep`, with tests for every scenario of the operating guide
- Customer app, Vendor app, Captain app and admin panel. Clicked through in a browser with the real API and an in-memory database

- Three sample shops in `infinity_dev`, with photos on the live server. Their names end in "(Sample)" and the Vendor test phone owns them. Remove or stop them before real customers use Laundry

## In progress

- The look of the Customer app after the design of 2026-12-29: `look.tsx` has its colours, letters (those of Fitness) and pictures. Seen in a browser from 280 to 760 points wide

## Next

- Deploy, so the live server knows prices per bag and the tabs "Per kg", "Per cloth" and "Per bag"
- An admin saves the real fees and commissions under Laundry > Settings. Until then the sample values of the guide count
- Try it on phones and with Razorpay test keys

## Blocked

- The business has to decide fees, what a late express order costs the shop, and how long photos and measurements are kept

## Log

- 2026-12-29, ratneshranve: every service has a photo-like picture in one style, and the pickup banner always shows the whole basket. Where each picture comes from is in `images/LICENSE.md` of the module.
- 2026-12-29, ratneshranve: new look for the Customer app: blue, with pictures for all 16 services, a pickup banner that fits every width, running orders, price tabs and an Account page. New price unit `bag`. FreshWash (Sample) has such a price, so an app from before this change cannot open that shop's page.
- 2026-12-29, Ankit: merged into `main`. The counter sale test failed on GitHub only because the clock of Prisma was 6 ms ahead of the sweep; the tests wait 0.1 second before each sweep now. The payout code did not change.
- 2026-12-29, ratneshranve: `npm run dev` of the backend stopped at the start on this branch, because the Laundry contracts used `export *`. They name everything now, and a test keeps it so.
- 2026-12-29, ratneshranve: built the module after the operating guide of the business: 26 tables, API, three apps and admin panel. Captains get a new kind of job, `laundry`, with two journeys for one order. Nothing of other modules behaves differently.
- 2026-12-23, Ankit: created this file from the state of the code.

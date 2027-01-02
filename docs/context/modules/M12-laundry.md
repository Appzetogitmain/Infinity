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

- 2027-01-02, ratneshranve: every address button of Laundry in the Customer app opens "Select a location" of the app, as in Fitness and Food. Laundry collects at the place picked there, and its choices are the addresses saved there. It no longer uses "Your addresses" (`src/kit/Addresses.tsx`), so an address saved only there has to be added again. A place without a pincode cannot be used. Not tried on a phone yet.
- 2026-12-31, aman kuril: the captain's page of a running journey has the new look of the Captain app ([driver-app](../driver-app.md)). The steps and the rules are the same. Seen in the browser preview with made-up answers; not tried on a phone. Needs a new build of the Captain app.
- 2026-12-31, aman kuril: a captain with a job of any other module gets no request here and cannot accept one; core checks it ([core](../core.md)). No migration. Needs a deploy.
- 2026-12-31, ratneshranve: Laundry has one page for joining, **Joining Requests** (`admin/Joining.tsx`): the papers of the owner and the shop are in one window with one approval. Vendor App Sign-ups is gone from its menu and leads there. The server approves a shop only after every paper that was sent has its own answer (`papersFirst`).
- 2026-12-31, ratneshranve: captains of Laundry work like those of Food, as ratneshranve decided. Each finished journey is booked in the one captain wallet (`bookJourney` in `custody.ts`, with `postDelivery` of the core), so laundry cash counts for the cash limit and pay can be withdrawn. Journeys that ended before this is deployed are not booked. The pages Journeys and Captain Earnings left the Laundry menu for Global > Captain Management. An admin of only Laundry cannot open them, as in Food.
- 2026-12-31, ratneshranve: the Laundry admin has the format of Food: its dashboard with charts and a white and a dark look, its menu headings, a page for each state of orders with filters, export and PDF, and new pages for payments, refunds, commissions, finance and reports. New read-only addresses `/admin/board`, `/admin/board/trends`, `/admin/board/profit` and `/admin/payments` (`board.ts`, `board.service.ts`); `/admin/summary` is gone, so deploy the panel and the backend together. No change to the database. Seen in a browser with an in-memory database and made-up orders.
- 2026-12-31, ratneshranve: fixed what the browser test found. A shop is no longer approved while its sign-up papers were sent back or not sent, as in Fitness. A refund that the shop pays is taken from its waiting money at once. The price beside "You said 5 kg" is that of the booking. Clearer texts for a shop without a location, a cancelled order that was not paid, and errors in the admin pages. Not deployed yet.
- 2026-12-31, ratneshranve: clicked the whole flow through in a browser on `infinity_dev`: sign-up, papers, approval, captain, pickup, new price, work, return, cash, complaint and refund, and also cancel, decline and refuse. The money was right to the paisa, except the pending money of a shop, fixed below. Left behind: one stopped shop "TEST Laundry UI (Sample)", one captain and four orders. Not tried: online payment, camera, GPS, notifications, plans, counter sales, home visits.
- 2026-12-29, ratneshranve: every service has a photo-like picture in one style, and the pickup banner always shows the whole basket. Where each picture comes from is in `images/LICENSE.md` of the module.
- 2026-12-29, ratneshranve: new look for the Customer app: blue, with pictures for all 16 services, a pickup banner that fits every width, running orders, price tabs and an Account page. New price unit `bag`. FreshWash (Sample) has such a price, so an app from before this change cannot open that shop's page.
- 2026-12-29, Ankit: merged into `main`. The counter sale test failed on GitHub only because the clock of Prisma was 6 ms ahead of the sweep; the tests wait 0.1 second before each sweep now. The payout code did not change.
- 2026-12-29, ratneshranve: `npm run dev` of the backend stopped at the start on this branch, because the Laundry contracts used `export *`. They name everything now, and a test keeps it so.
- 2026-12-29, ratneshranve: built the module after the operating guide of the business: 26 tables, API, three apps and admin panel. Captains get a new kind of job, `laundry`, with two journeys for one order. Nothing of other modules behaves differently.
- 2026-12-23, Ankit: created this file from the state of the code.

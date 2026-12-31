# M11: Beauty, Salon & Spa

Owner: Dev 4 · Folder: `beauty` · [Spec](../../modules/M11-beauty.md)

**Status:** In progress

All 15 features are written. Release 1 (visits at the salon) is on `main`, and its tests passed on GitHub with a temporary database. Release 2 (bridal, home visits, packages and memberships, products, laser, courses) is new: its integration tests have not run yet. Neither release was tried on the real server.

## Done

- Release 1 on `main` (F01 to F07 and F10): API, Customer app, Vendor app and admin pages, with `tests/beauty.int.test.ts` passing on GitHub

- New bookings in the Vendor app: a popup over every page with "Slide to accept" and "Reject", for all salons of the owner at once. It asks `GET /beauty/partner/incoming` every 5 seconds. A booking that the salon confirmed by itself also comes up and is pushed (`push.ts`)

## In progress

Release 2, with type check, lint, unit tests and builds passing. The main screens were opened in a browser with stand-in API answers only.

- Bridal (F08): the salon sets an advance and the days until cancelling is free (`advanceBps`, `freeCancelDays`, for any service). Bookable 365 days ahead (admin setting)
- Home visits (F09): the salon sets travel charge, distance and travel time. One person does everything, no chair is taken, and the way is kept free in the calendar. No commission on the travel charge
- Packages and memberships (F11, F15): `sales.service.ts`. Each visit of a plan is a row in `beauty_sessions` with its share of the price. The salon gets it when the visit is done, or after the last day
- Products (F12): stock, ordered in the app, collected at the salon or delivered by a captain, paid online, at the salon or in cash at the door
- Laser (F13): only with a licence that an admin approved and that is valid on the day, a room, a person with a qualification and a patch test. Not for children, not at home
- Courses (F14): seats, dates, and full price back until the days the salon sets
- Packages, products and courses are orders of their own (`sale.flow.ts`), next to the visits (`beauty.flow.ts`)

- Coupons (`coupons.service.ts`): made by an admin, for visits and products, not for packages and courses. The platform pays: the order total is after the coupon, the salon gets its share plus the coupon, and commission is on the full price
- Withdrawals (`withdrawals.service.ts`): the owner asks, an admin approves, pays outside the app and writes the reference. The money leaves the balance when asked and comes back when rejected or cancelled. One open request per owner. The bank details are encrypted, and looks at them are in the audit log
- Admin: reports, payments, settlements, withdrawal requests, coupons, product deliveries (ask captains again), reviews. Type check, lint and unit tests pass; the report queries ran on `infinity_dev`, and the pages were opened in a browser with stand-in answers. Not tried on a phone

## Next

- **Deploy the backend before the next build of the Vendor app**: the app needs `GET /beauty/partner/incoming` and `/incoming/orders`, without them nothing rings
- Push release 2 and read the result of `tests/beauty.int.test.ts` on GitHub
- The three Beauty migrations are applied to `infinity_dev` (2026-12-28)
- `20270103090000_beauty_delivery` is applied to `infinity_dev` (seen 2026-12-29). Set distance, charge and captain pay under Beauty > Settings. Try one delivery with the three test phones
- Cash that captains hand in is not recorded on the server, as in Food and Grocery
- Before the launch: switch off or remove the three demo salons of `src/scripts/seed-beauty.ts`. Customers of the live site see them too
- Try with two test phones: a visit, an advance, a package with a refund, a product, and an online payment
- A push message when a product is ready: the customer only sees it in the app
- The clinic licence is still a link: an uploaded photo is public, and a licence should be private
- Uploaded photos are files of the server that got them, while the database is shared: a photo uploaded through a local backend does not show on the live site. `npm run files:pull` brings photos to a PC
- Try the photo picker on a real phone. It needs a new build of the Vendor app (`react-native-image-picker`)
- `20270113090000_beauty_admin_money` is applied to `infinity_dev` (2026-12-30). Deploy the backend before the next build of the apps

## Blocked

- The brief has no main flow. The PM must confirm the one that is built
- Is a late-cancelled visit of a package lost? Now it is when a late fee is set in the admin settings, otherwise the package gets it back
- Home visit: when nobody opens after the salon set "On the way", it can only cancel with a full refund. The approved flow has no other step
- **A payment can be taken and not booked, in every module.** `RAZORPAY_WEBHOOK_SECRET` is not saved in the developer panel, so a payment only counts when the app reports it. On 2026-12-29 two test payments (Fitness, adding money) were captured at Razorpay and still "created" with us. Save the secret, or let `core/payments` ask Razorpay about open payments (needs a decision on core)

## Log

- 2026-12-31, aman kuril: a captain with a job of any other module gets no request here and cannot accept one; core checks it ([core](../core.md)). No migration. Needs a deploy.
- 2026-12-30, for shubhamjamliya: the money side of the admin panel: reports, payments and refunds, salon settlements, withdrawal requests, coupons, product deliveries and reviews. Withdraw page in the Vendor app and coupons in the Customer app. Migration `20270113090000_beauty_admin_money`, applied to `infinity_dev`. Run `npx prisma generate`.
- 2026-12-30, for shubhamjamliya: more space over the header in the Customer and Vendor apps (`headerTop`).
- 2026-12-29, shubhamjamliya: a product delivery now books the captain's pay and cash into the captain wallet.
- 2026-12-29, for shubhamjamliya: the home page of the salon in the Vendor app ends with "All bookings and orders" (`Everything.tsx`): All, Bookings, Products, and Others (packages and courses, only when there are any), the newest first. It holds the last 200 bookings and the last 200 orders, 20 at a time. A tap opens the visit, or the one order. No change to the API. Seen in the browser with the local API, not on a phone.
- 2026-12-29, for shubhamjamliya: a new product order rings in the Vendor app too, with a popup to accept or reject it (`OrderPopup.tsx`; the frame shared with bookings is `AlertPopup.tsx`). New route `GET /beauty/partner/incoming/orders`, no migration. It is pushed to a closed app (`tellSalonOfOrder`); that card only opens the app. **"Accept" is kept on that phone only**: the order stays `placed` until "Packed and ready", so another phone of the owner still rings. Packages and courses do not ring. Tried in the browser with the local API: ring, reject and accept; not on a phone, and no push was sent.
- 2026-12-29, for shubhamjamliya: "Route not found" on the home page of the salon in the Vendor app came from the live server, which does not have `GET /beauty/partner/incoming` yet. The page now says that new bookings cannot be checked. A simpler home page was tried and taken back at their request.
- 2026-12-29, for shubhamjamliya: Customer app: a product order that is paid when collected or at the door no longer shows "Pay online" and "Pay from my wallet"; its bill says when to pay. The API still accepts an online payment for it.
- 2026-12-29, for shubhamjamliya: online payment. The Customer app hid why a payment right after booking or buying failed; the page of the visit or order now shows it (`pay.ts`, `problem` of the route). When the payment screen closed well but our server has not booked it, the customer is told not to pay twice. Ran against `infinity_dev` with the test phones and Razorpay test orders: visit, package and product paid online, wallet, wrong signature, repeated and late payment, refunds, and a visit up to the bill. The answer of the payment screen was made by a script, so **the Razorpay screen itself was not tried on a phone**. The demo bookings of the test customer named "E2E" come from this.
- 2026-12-29, shubhamjamliya: the captain's pay for a product delivery comes from Global > Captain Commission once saved; until then the saved amount. The field left Beauty Settings.
- 2026-12-29, rituRajsinghchouhan: new look for the salon side of the Vendor app, in the green, gold and serif titles of Beauty in the Customer app (`skin.ts`), and a popup for new bookings (`BookingPopup.tsx`, `Slide.tsx`, `incoming.ts`). Until now nothing told the owner about a booking when the salon confirms by itself, which is the default. New route `/beauty/partner/incoming`, no migration. The new integration case has not run yet.
- 2026-12-28, shubhamjamliya: the app now offers the wallet when booking a visit and when buying products. The server is unchanged.
- 2026-12-28, rituRajsinghchouhan: the Beauty pages of the Customer app no longer slide in, and their cards and banners fit every screen width. Next idea: zones made by an admin.
- 2026-12-28, rituRajsinghchouhan: home delivery of products by captains (`delivery.service.ts`, `riders.ts`, `shared/contracts/beauty/delivery.ts`). Captains near the salon are asked when the salon marks an order as packed. The salon gets the whole price less commission, also when the captain took cash; the delivery charge stays with the platform, unless the salon brings the order itself. New migration `20270103090000_beauty_delivery` (only new columns), not applied: until it is, orders of packages, products and courses fail. Run `npx prisma generate` after pulling. The new integration case has not run yet.
- 2026-12-28, rituRajsinghchouhan: redesigned the salon side of the Vendor app (`Home.tsx`, `Services.tsx`, `look.tsx`). The main step of a visit is a button at the bottom, and rarely used settings of a service are folded. The date and arrows of the calendar were white on a light page and are visible now. No change to the API.
- 2026-12-28, rituRajsinghchouhan: an admin can write the description of an item (`GET /beauty/admin/items`, `PATCH /beauty/admin/items/:kind/:id`). The salon writes it in the Vendor app, and the last one who saves wins. The demo products got descriptions in `seed-beauty.ts`; run it to add them.
- 2026-12-28, rituRajsinghchouhan: `GET /beauty/market` gives the products, courses and packages of the nearest 60 salons, for the new Shop tab of the Customer app.
- 2026-12-28, rituRajsinghchouhan: new look for Beauty in the Customer app: a first page with a hero, filters, a grid of salons and banners. An admin uploads the banners under Beauty > Banners (`/beauty/admin/banners`, kept in `beauty_settings` under the key `banners`, no migration). A banner changes no price. "Save up to" on a salon is worked out from its packages and memberships (`bestOffer`).
- 2026-12-28, rituRajsinghchouhan: salon owners upload photos of the salon, services, staff, packages, products and courses (`POST /beauty/partner/photos`, `photos.ts`). The Customer app shows them all. The demo salons have photos (links to Unsplash).
- 2026-12-28, rituRajsinghchouhan: added `src/scripts/seed-beauty.ts` and ran it on `infinity_dev`: three demo salons in Indore, owned by the vendor test phone. Fixed the shop routes, which had no contracts under `npm run dev` (`export *`).
- 2026-12-28, rituRajsinghchouhan: added release 2: bridal, home visits, packages, memberships, products, laser and courses. New migration `20261229100000_beauty_release_2` (new tables and columns, `chair_id` of a visit may be empty), not applied. Run `npx prisma generate` after pulling.

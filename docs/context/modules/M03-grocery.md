# M03: Grocery & Daily Needs

Owner: Dev 3 · Folder: `grocery` · [Spec](../../modules/M03-grocery.md)

**Status:** In progress

## Done

- Grocery API: stores, catalog, cart, orders paid in cash or online, saved items, ratings, the seller side and the admin side. Details in [the spec](../../modules/M03-grocery.md#what-is-built).
- Customer app, with a new design in mint: Home and Categories at the bottom, and at the top one icon for each main category of the admin. Banners of the admin show in it
- The seller side of the Vendor app
- Server for delivery partners (`/grocery/driver/...`, resend for the store), unit tests only.
- Every admin page is connected to the API, in the same design as our other app. Some save things that no app uses yet. Reading was checked; saving was not tried in a browser.
- Coupons, product campaigns (the price in the app and on the bill), basic campaigns (a strip with the title on the app home while they run) and cashback (to the wallet on delivery) work in the Customer app. The platform bears coupons and cashback; the store bears a campaign price. Unit tests and a read-only query check; not tried on a phone
- Feedback from the Customer app (Your orders) and the Vendor app (More), and seller payouts in the Vendor app (More > Payouts). The screens pass type check and lint; not clicked through

## In progress

- Nothing

## Next

- A record of the cash partners hold and what they are paid (the pay per order is set on Global > Captain Commission > Delivery Commission)
- Try the save, approve and delete buttons of the admin pages with a real admin login
- Online payment: save the Razorpay keys and the webhook secret in the developer panel, then try a payment, a cancelled payment and a refund on a phone. It was only tested with unit tests
- Give "Your orders", "Saved" and the list of all stores a place in the Customer app: no button opens them now
- Give the categories transparent pictures in the admin; most have a sample circle with the word "CATEGORY". Electronics and Decor have no products yet
- Correct the note on the admin page Banners: it still says that the Customer app does not read them
- Get the open questions answered

## Blocked

- 3 [open questions](../../modules/OPEN_QUESTIONS.md) need answers
- The delivery money pages are still empty

## Log

- 2026-12-29, shubhamjamliya: In the Grocery admin menu the order pages are behind one **Orders** button, like Food's. The other headings stay listed open.
- 2026-12-29, shubhamjamliya: a delivered order now books the captain's pay and cash into the captain wallet. The cash limit page of Grocery, which had no effect, is removed.
- 2026-12-29, shubhamjamliya: the captain's pay for an order comes from Global > Captain Commission once saved (by distance); until then Grocery's own amount. The page **Delivery Fee Management > Delivery Men** is gone.
- 2026-12-29, shubhamjamliya: connected the seven Grocery admin features that nothing used: coupons, both campaigns, cashback, feedback, seller withdrawals and their methods. The bill has new fields (`discountPaise`, `couponCode`, `cashbackPaise`, `cashbackOfferId`); no migration. The apps call the live server, so they need a deploy.
- 2026-12-29, shubhamjamliya: removed the admin pages Sign-up Documents, Seller Approvals and Seller Complaints, and `/grocery/admin/sign-up-documents`. Sellers send papers through the shared Vendor App Documents; a new store is approved in All Sellers > Pending. Needs a deploy.
- 2026-12-29, shubhamjamliya: removed "Store Setup & Settings" and `/grocery/admin/business`: the company details come from Global > Settings > Business Setup.
- 2026-12-28, shubhamjamliya: the app now offers Wallet at checkout: the order is placed as online and paid from the balance at once. The server is unchanged, so order pages say "Paid online".
- 2026-12-26, ajaypanchal761: grocery orders can be paid online. `paymentMethod` is `cash` or `online`. An online order starts as `due`; the store, its lists and numbers do not see it until core/payments reports it paid (`onPaid`), and it can only be cancelled until then. Cancelling a paid order puts the money into the customer's wallet (`refunded`). An order nobody pays or accepts is cancelled after the time in Settings, which starts again with the payment. The cash limit and the cash block count only for cash. The keys are read from the developer panel, not from `.env`; it has none yet, so no real payment was made.
- 2026-12-26, ajaypanchal761: the Customer app's Grocery screens are rebuilt (`apps/customer-app/src/modules/grocery`): first page, Categories, category page, search, product sheet, cart, orders, store and saved pages. `Browse.tsx` is gone. The icons at the top are the main categories of the server, without their names; `tabs.ts` picks the icon and colour of each by its name, and a name it does not know gets a basket. The shop last seen near an address is kept on the phone (`lastShop` in `shelves.ts`) and shows at once until the server answers, so a price can be old for a moment. When a type in it changes, give its key `SAVED` the next number. The address is always the place of the home page; "Change" opens the app's own "Select a location". A product that is added flies into the cart (`Flight.tsx`). The bill always shows the platform fee and the GST of the server, also when they are 0 in the admin's Settings. "Pay using" offers Online and cash; Wallet is "Coming soon". Photos of categories, products, stores and banners come from the server; the app's own pictures (`design/grocery`) only decorate or stand in where there is none.  The first page was looked at on a phone with the development database, the other pages mostly in the browser preview only; no order was placed. `banner-fresh.jpg`, `banner-snacks.jpg` and `banner-kitchen.jpg` are no longer used.
- 2026-12-25, shubhamjamliya: a delivery partner can now take a grocery order (offers, accept, status, release); the store can ask again and can no longer mark "picked up" or "delivered" once one has it. The partner's pay is `riderPayPaise` in `/grocery/admin/delivery-limits`, 0 until saved, and has no screen yet. The cash of an order a partner delivered no longer counts as held by the store (seller withdrawals and insights), but **nothing records what the partner holds**. Migration `20261226109000_grocery_riders` was applied to `infinity_dev` the same day; grocery orders failed on PCs until then.
- 2026-12-24, shubhamjamliya: all Grocery admin pages have the design of our other app and are connected, with a dashboard of coloured boxes. New: sellers and approvals, admin catalog, stock with history and a sheet to upload, price adjustment with preview and revert, seller withdrawals and methods, coupons, campaigns, banners, cashback, subscribers, feedback and safety reports. **A product that a seller adds or changes now waits for an admin**, and customers see only approved ones; the Vendor app shows this. `GET /lists/customers` is replaced by `GET /customers`. Blocking a customer here blocks the account in the whole app. Three migrations that only add are applied to the development database: `20261226106000_grocery_catalog`, `..107000_grocery_desk` and `..108000_grocery_withdrawals_and_marketing`; without them the Grocery API fails. Each page was opened in a browser with a stand-in login and read-only answers from the development database. No save, approve or delete button was tried, no real admin login was used, and the integration tests were not run.
- 2026-12-24, shubhamjamliya: sellers can add many products from a pasted list (`partner-extra.*`), see their storefront, and add or switch stores. `npm run db:import` now gives each store a made-up owner, so someone can log in as the seller; the 11 sample stores in the development database have one.
- 2026-12-24, shubhamjamliya: the seller side of the Vendor app (`apps/vendor-app/src/modules/grocery`) has a "More" tab with four pages: Insights (today, 7 or 30 days: orders, sales, average order, cancelled, orders and sales by day as bars, best sellers and products that sold nothing), Sales and earnings (items total, commission, the store's share and cash collected, in total and day by day; it says that payouts are not recorded for stores yet and shows no balance), Ratings and reviews, and Help and support (the seller's `grocery` tickets through core support, with a new request and a conversation that is read again every 10 seconds). New API: `GET /grocery/partner/stores/:storeId/insights?from&to` (India days, both needed, at most 90; counted from the store's own orders, at most 20,000; the sums are `insightsOf` in `partner.service.ts`, tested in `tests/insights.test.ts`). Typecheck, lint and unit tests pass; the route was not run against a database and the pages were not yet looked at on a phone or in a browser.
- 2026-12-24, shubhamjamliya: the support screen is in the Grocery admin menu (Support Tickets, Contact Messages, Seller Complaints) and the new lists route is mounted.
- 2026-12-24, shubhamjamliya: connected 17 more Grocery admin pages without a new table: Assigned to Delivery, Cancellation Requests, Cancelled, the seven Payments & Refunds lists, the Transaction, Order, Seller Sales, Tax and Expense reports, Customer List and Seller Commission. New API under `/grocery/admin`: `GET /report`, `GET /lists/orders` and `GET /lists/customers` (`admin-lists.routes.ts`, `reports.service.ts`, `totals.ts`, contracts in `shared/contracts/grocery/reports.ts`), with date filters in India days, lists of at most 500 rows and "Export" to CSV in the browser. "Payment Failed", "Refund Pending" and "Refunded" are honest empty pages until online payment exists. The router must be mounted in the admin routes of `grocery.routes.ts`. Typecheck, lint and unit tests pass; the two SQL queries were not run against a database yet.
- 2026-12-24, shubhamjamliya: Grocery has saved items and ratings like Food: hearts on products and stores, a "Saved" page with a Wishlist tab, "Rate your experience" on a delivered order and a reviews sheet on the store page. Migration `20261224180000_grocery_extras` (rating totals on stores, `grocery_favorites`, `grocery_reviews`) is applied to the development database. No admin page hides a grocery review yet.
- 2026-12-24, shubhamjamliya: Customer app: a bar at the bottom (Home, Category, Orders, Profile) on the main pages, and coming back to Grocery no longer loads everything again. Fixed the store cards in "Top Sellers", which had no width in the browser preview.
- 2026-12-24, shubhamjamliya: the first page of Grocery in the Customer app has a strip of three sliding banners (fresh picks, snacks, home essentials). The pictures are in the app (`src/modules/grocery/images`), not on the server; a tap opens the shelf of the store shown.
- 2026-12-24, shubhamjamliya: the sample stores' and products' photos are now in our own file storage, stored as paths (see the core log). Run `npm run files:pull -- <address>` in `backend` to get them on your PC.
- 2026-12-24, shubhamjamliya: added 11 sample stores, 11 categories and 121 products from our other app to the development database with `npm run db:import` (see the Food log). Photos are links to that app's server. Store owners and phone numbers are made up.

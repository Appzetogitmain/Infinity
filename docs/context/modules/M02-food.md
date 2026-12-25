# M02: Food & Dining

Owner: Dev 3 · Folder: `food` · [Spec](../../modules/M02-food.md)

**Status:** In progress

## Done

- Food API: restaurants, menu, quote, orders, coupons, fees, reports and saved texts. Details in [the spec](../../modules/M02-food.md#what-is-built).
- Customer app: ordering with cash on delivery and order tracking
- Every admin page except "Application Support Deposit" is connected to the API, in the same design as our other app. Some save things that no app uses yet, see [the spec](../../modules/M02-food.md#what-is-built). Reading was checked; saving was not tried in a browser.
- Vendor app: restaurant registration, orders, menu and settings. Accepting a live order is not yet tested there.
- Server for delivery partners: a restaurant can ask them again (`resend`), a driver can give an order back before pickup (`release`) and holds one food order at a time. Unit tests only.

## In progress

- Nothing

## Next

- Connect the Driver app
- Try the save, approve and delete buttons of the admin pages with a real admin login
- Say what "Application Support Deposit" is, or remove it
- Decide who pays for a coupon made by a restaurant
- Get the open questions answered

## Blocked

- 3 [open questions](../../modules/OPEN_QUESTIONS.md) still need a decision. The first version uses temporary answers.
- Delivery from the apps has not been tried against a server yet

## Log

- 2026-12-25, shubhamjamliya: new `POST /food/partner/restaurants/:restaurantId/orders/:id/resend` and `POST /food/driver/orders/:id/release`; orders carry `askedAt`. A driver with an unfinished food order gets no offers and `HAS_ORDER` on accept. One who gave an order back is not offered it again. A driver can still hold one food and one grocery order at once. No database change; `npm run test:integration` was not run.
- 2026-12-24, shubhamjamliya: all Food admin pages have the design of our other app, and the dashboard has its coloured boxes. New API files, all under `/food/admin`: `people`, `marketing`, `notifications`, `order-desk`, `menu-admin`, `restaurants` and `finance` (`*.routes.ts`). Five migrations that only add are applied to the development database: `20261226100000_food_bulk_orders`, `..101000_food_combos`, `..102000_food_document_details` and `..105000_food_marketing`, with `20261225120000_food_category_approval` before them. The Store 99 switch and price ceiling now apply to customers. Saved but without effect yet: cashback, refer and earn, combos, push, SMS and mail. Each page was opened in a browser with a stand-in login and read-only answers from the development database. No save, approve or delete button was tried, no real admin login was used, and the integration tests were not run.
- 2026-12-24, shubhamjamliya: menu categories now have an approval. One that a restaurant makes waits for an admin on the new Categories page, who can approve, reject or share it with every restaurant; a new name or photo of an approved one waits too. A category also has a diet (veg, non-veg, both), a delivery zone and a parent (`categories.*`, migration `20261225120000_food_category_approval`, applied to the development database). It was tested against the development database; the page was seen with sample answers, not with an admin login.
- 2026-12-24, shubhamjamliya: payout requests: an owner asks in the Vendor app, an admin approves, rejects or marks paid on "Withdrawal Requests", and the payout goes into the same ledger as before (`withdrawals.*`, migration `20261225110000_food_withdrawals`, applied to the development database). Also a monthly sales and tax summary for the owner. Coupons made by a restaurant are written (`partner-offers.*`) but not switched on: the platform would pay for them.
- 2026-12-24, shubhamjamliya: Vendor app: three business pages for restaurant owners in `apps/vendor-app/src/modules/food/more/` (Earnings, Documents, Help & support), exported as `moreScreens` and not yet added to the app's More list. New API `GET /food/partner/restaurants/:restaurantId/earnings?from&to` for the owner: earned, paid and due (the same sums as the admin's settlements), the restaurant's payouts, and delivered orders day by day. No database change. A document can be sent only from a browser, because the app has no file chooser on a phone yet. Checks pass; not yet looked at on a screen or tried against a server.
- 2026-12-24, shubhamjamliya: more admin pages work: Sign-up Documents, Document Reviews, Partner Documents (private files, `20261224210000_food_documents`), Delivery Zones and Live Map (`20261224230000_food_zones`; the customer list does not yet check zones), Support Tickets, Enquiries, Customer Complaints and Order Help (the shared support screen), and Admin Users & Roles (roles are stored but no route enforces them yet). `/food/dishes` takes `brandId`, and the customer app's brand row filters by it. All these migrations are applied to the development database. None of these pages has been opened in a browser yet.
- 2026-12-24, shubhamjamliya: four more admin pages work with the API: Restaurant Settlements, Delivery Partner Settlements, Cash Collection and Cash Reconciliation. An admin records a payout or cash handed in (`/food/admin/payouts`); a wrong entry is taken back by a new one, never changed. Balances are worked out from delivered orders and the new table `food_payouts`. Migration `20261224200000_food_payouts` (one new table) is written but **not applied yet**: until it is, these pages show an error. Unit tests cover the sums; the database queries have not been run against a database yet.
- 2026-12-24, shubhamjamliya: four admin pages now work with the API: Banners & Sliders (with photo upload), Item Brands, Store 99 (with "recommended") and Ratings & Reviews (an admin can hide a review; the restaurant's rating follows). Migration `20261224170000_food_banner_words` (five text columns on `food_banners`) is applied to the development database. The admin panel can now upload a photo (`adminSession.upload`) and send DELETE. The customer app does not read the admin's banners or brands yet.
- 2026-12-24, shubhamjamliya: Customer app: hearts to save dishes and restaurants, a "Saved" page, "Rate your experience" on a delivered order and a reviews sheet on the restaurant page, all on the API added earlier. A bar at the bottom (Home, Orders, Wishlist, Profile) on the main pages. Coming back to Food no longer loads everything again. Checks pass; not yet looked at on a screen.
- 2026-12-24, shubhamjamliya: the purple banner on the first page of Food is replaced by the same sliding strip, with food banners whose pictures are in the app. `/food/banners` is not used by the app yet: the table has no place for a badge, a second line and a button.
- 2026-12-24, shubhamjamliya: the import now brings in every sample restaurant (11) and dish (30). A restaurant without a place on the map comes in switched off until an admin sets its place. A category whose name already exists is reused, so cuisines are not listed twice; five empty duplicates from the first run were removed.
- 2026-12-24, shubhamjamliya: migration `20261224160000_food_catalogue_extras` is applied to the development database. It only adds: a logo and rating totals on restaurants; the price before a discount, "recommended", the 99 Store mark and a brand on dishes; and the tables `food_brands`, `food_banners`, `food_favorites` and `food_reviews`. New API for customers: `/food/dishes` (popular, deals, budget, 99 Store, search), `/food/banners`, `/food/favorites`, `/food/restaurants/:id/reviews` and `POST /food/orders/:id/review`. The customer app's first page uses the dish lists and shows ratings and discounts; saving favourites and rating an order have no screens yet. The sample restaurants' photos are now copied into our own file storage: after pulling, run `npm run files:pull -- <address>` in `backend` or their photos will not show on your PC.
- 2026-12-24, shubhamjamliya: added 10 sample restaurants and 29 dishes from our other food app to the development database, with their photos as links to that app's server. Run again any time with `npm run db:import -- <file>` in `backend` (`src/scripts/import-catalogue.ts`); it updates the same rows and deletes nothing. Owners and phone numbers of these restaurants are made up. Original prices, ratings and "recommended" marks are not stored yet: Food has no columns for them.
- 2026-12-24, shubhamjamliya: the Customer app's Food screens now use their own red and grey colours (`f` in `src/modules/food/parts.tsx`) instead of the app's purple, at the developer's request. The address pages are shared and stay purple. Checks pass; not yet looked at on a phone.
- 2026-12-24, shubhamjamliya: added to the Customer app Food screens: a "View All" page for the dish rows, dishes in the search results, an "Order placed!" page after checkout, a back-to-top button, voice search (Android) and a footer. Checks pass; still not looked at on a phone.
- 2026-12-24, shubhamjamliya: gave the Customer app's Food screens a new layout, modelled on the food tab of another of our apps: purple top with the address and a greeting, search with Veg Mode, cuisine circles, dish rows, restaurant rows, restaurant page with a photo on top, round cart bar, new cart, orders and tracking pages. Same purple, same API and flow. The dish rows read the menus of the first 6 open restaurants, because the API has no dish feed. Typecheck, lint and tests pass, but nobody has looked at it on a phone or in the browser preview yet.
- 2026-12-24, shubhamjamliya: added the restaurant side of the Vendor app.
- 2026-12-24, shubhamjamliya: built the Food API, the Customer app screens and the admin pages.
- 2026-12-23, Ankit: created this file from the state of the code.

# M03: Grocery & Daily Needs

Owner: Dev 3 · Folder: `grocery` · [Spec](../../modules/M03-grocery.md)

**Status:** In progress

## Done

- Admin panel page layouts only. They show no data and save nothing, because no backend exists for this module.

## In progress

- Nothing

## Next

- Get the open questions answered
- Agree the contracts in `shared/contracts/grocery`

## Blocked

- 3 [open questions](../../modules/OPEN_QUESTIONS.md) need answers
- Customer and partner login does not exist in core yet

## Log

- 2026-12-24, shubhamjamliya: the support screen is in the Grocery admin menu (Support Tickets, Contact Messages, Seller Complaints) and the new lists route is mounted.
- 2026-12-24, shubhamjamliya: connected 17 more Grocery admin pages without a new table: Assigned to Delivery, Cancellation Requests, Cancelled, the seven Payments & Refunds lists, the Transaction, Order, Seller Sales, Tax and Expense reports, Customer List and Seller Commission. New API under `/grocery/admin`: `GET /report`, `GET /lists/orders` and `GET /lists/customers` (`admin-lists.routes.ts`, `reports.service.ts`, `totals.ts`, contracts in `shared/contracts/grocery/reports.ts`), with date filters in India days, lists of at most 500 rows and "Export" to CSV in the browser. "Payment Failed", "Refund Pending" and "Refunded" are honest empty pages until online payment exists. The router must be mounted in the admin routes of `grocery.routes.ts`. Typecheck, lint and unit tests pass; the two SQL queries were not run against a database yet.
- 2026-12-24, shubhamjamliya: Grocery has saved items and ratings like Food: hearts on products and stores, a "Saved" page with a Wishlist tab, "Rate your experience" on a delivered order and a reviews sheet on the store page. Migration `20261224180000_grocery_extras` (rating totals on stores, `grocery_favorites`, `grocery_reviews`) is applied to the development database. No admin page hides a grocery review yet.
- 2026-12-24, shubhamjamliya: Customer app: a bar at the bottom (Home, Category, Orders, Profile) on the main pages, and coming back to Grocery no longer loads everything again. Fixed the store cards in "Top Sellers", which had no width in the browser preview.
- 2026-12-24, shubhamjamliya: the first page of Grocery in the Customer app has a strip of three sliding banners (fresh picks, snacks, home essentials). The pictures are in the app (`src/modules/grocery/images`), not on the server; a tap opens the shelf of the store shown.
- 2026-12-24, shubhamjamliya: the sample stores' and products' photos are now in our own file storage, stored as paths (see the core log). Run `npm run files:pull -- <address>` in `backend` to get them on your PC.
- 2026-12-24, shubhamjamliya: added 11 sample stores, 11 categories and 121 products from our other app to the development database with `npm run db:import` (see the Food log). Photos are links to that app's server. Store owners and phone numbers are made up.
- 2026-12-24, shubhamjamliya: gave the Customer app's Grocery screens (`apps/customer-app/src/modules/grocery`) a new layout: a first page built on the shelf of the nearest open store (Top Sellers, Top Offers, a row for each category, brands, filters), a store page, Top Sellers and Categories pages, a product sheet, and new cart, orders, tracking and "Order placed!" pages. Grocery uses its own green and grey colours (`parts.tsx`, `g`) instead of the app's purple, at the developer's request; the address pages are shared and stay purple. Typecheck, lint and tests pass; not yet looked at on a phone. The Done and Next lists above do not yet describe the Grocery API and app that are being built.
- 2026-12-23, Ankit: created this file from the state of the code.

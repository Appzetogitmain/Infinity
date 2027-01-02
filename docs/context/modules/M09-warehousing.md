# M09: Warehousing & Fulfilment

Owner: Dev 3 · Folder: `warehousing` · [Spec](../../modules/M09-warehousing.md)

**Status:** In progress. Releases 1 and 2 are on `main`, and their tables are in `infinity_dev`. The whole flow was tried there on 2026-12-29 with the test phones. The code is not deployed, and was not tried on a phone. What is built, and what is not, is in the spec.

## Done

- Contracts in `shared/contracts/warehousing`, 34 tables in `warehousing.prisma`, and the API under `/warehousing/partner` and `/warehousing/admin`
- Storage contracts with an online deposit, arrivals, bins, stock with movements, orders with CSV import, picking, packing, dispatch, returns and count tasks
- `stock.ts` is the only file that changes stock. Every scan has a number of its own (`scanId`) and counts once, also when a phone sends it again
- Job `warehousing.sweep`, every minute: old quotes, waiting orders and the daily measuring of reserved places
- Web panel `/vendor/warehousing`: the seller's pages, and all pages of a warehouse, with QR labels for bins and parcels
- Vendor app: invitations, registering a warehouse, arrivals, picking, packing, dispatch, stock and put-back. Without internet, scans of arrivals and picking wait on the phone and are sent in order
- Admin panel: warehouses (approve, add one of Infinity), contracts, stock and movements, partner sign-ups and papers
- Release 2: invoices, returns with grades, counts, transfers and collections, packing jobs, cold rooms, renting and pick shelves, on the server, in the web panel and in the Vendor app. The app has the seller's pages too
- Unit tests of the rules and of whole journeys through the API, and of the app's rules

Tried in a browser on 2026-12-29 with the real API code and a database in memory: from the registration to a delivered hand-over, with a lost connection, a wrong bin, a short delivery and a cancelled order. The same way for Release 2: an invoice paid from the balance, a transfer with a lost box, a collection, a packing job, a count by two people, and a cold room alarm.

## In progress

- Nothing

## Next

- Deploy the server with its worker: without the worker no storage day is counted and no monthly invoice is written
- Try the app on a phone: the camera, a Bluetooth scanner, and a real loss of connection
- Try a real temperature sensor
- Dark stores for Grocery: agree with the head on how one module hands an order to another

## Blocked

- The PM must approve the flows and the answers in the [open questions](../../modules/OPEN_QUESTIONS.md)
- The head must review the shared changes: the tables, and payments for partners in core
- Partners cannot withdraw: core has no withdrawals for them. A returned deposit can pay the next invoice, but a warehouse partner cannot take out what it earned
- If the login ends while scans wait on the phone, logging out removes them

## Log

- 2027-01-02, aman kuril: tested contract, arrival, order, picking, packing, dispatch, graded returns, transfer, count, packing job and CSV import on `infinity_dev` before going live, and fixed what was found; deployed the same day (`f06689c`). **A blocked batch now puts its orders on hold and cannot be packed.** An old page can no longer start a check again or accept a difference twice. Only storage contracts take orders. In the Vendor app a second stock change after the first one works, the sellers' logout also warns about scans that were not sent, and the last day to decide on a return is no longer a day early. A finished urgent order no longer stays on top of the list. Admin pages and a real online deposit were not tested.
- 2026-12-30, aman kuril: the Customer app has one page, which sends people to the Vendor app. When that app is on Google Play, put its address in `vendorAppLink` in `apps/customer-app/src/modules/warehousing/index.tsx`: the "Coming soon" line becomes a button.
- 2026-12-29, warehousing developer: tried on `infinity_dev` with the real server, the web panels and the Vendor app in a browser: sign-up, papers, approval, contract with a deposit, arrival, orders (five at once for the same stock), picking, packing, dispatch, return, count, transfer, packing job, cold room, end of a contract and its invoice. Every bin agrees with the movements. Fixed: a picker still saw the invitation of a rejected warehouse. Not tried: a phone, a scanner, a sensor, Razorpay, an invoice of a full month. Reads take about 0.4 s from a developer's PC, writes 0.6 to 2 s. The test data stays: two warehouses "TEST Godown" (approved, so a seller can find them), two "TEST Warehouse" (rejected), and the seller "TEST Traders". Switch the two godowns off in the admin panel before real sellers use it.
- 2026-12-29, warehousing developer: both migrations are applied to `infinity_dev`. No code was deployed.
- 2026-12-29, warehousing developer: Release 2 is written, with 13 more tables. All sellers' and warehouse pages are on the web and in the app.
- 2026-12-29, warehousing developer: Release 1 is written: backend, web panel, Vendor app and admin pages. The migration has not run on any database. Do not deploy the code without it: `/warehousing` and its job would fail, and the Vendor app asks `/warehousing` when it opens.
- 2026-12-23, Ankit: created this file from the state of the code.

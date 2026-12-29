# M09: Warehousing & Fulfilment

Owner: Dev 3 · Folder: `warehousing` · [Spec](../../modules/M09-warehousing.md)

**Status:** In progress. Releases 1 and 2 are written, on `feature/M09-F01-warehousing-release-1` ([PR 18](https://github.com/Appzetogitmain/Infinity/pull/18)). They have not run on `infinity_dev` or on a phone. What is built, and what is not, is in the spec.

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

- Apply the migrations `20270107090000_warehousing` and `20270108090000_warehousing_release_2` to `infinity_dev`, then try it there. Both only add
- Try the app on a phone: the camera, a Bluetooth scanner, and a real loss of connection
- Try a real temperature sensor
- Dark stores for Grocery: agree with the head on how one module hands an order to another

## Blocked

- The PM must approve the flows and the answers in the [open questions](../../modules/OPEN_QUESTIONS.md)
- The head must review the shared changes: the tables, and payments for partners in core
- Partners cannot withdraw: core has no withdrawals for them. A returned deposit can pay the next invoice, but a warehouse partner cannot take out what it earned
- If the login ends while scans wait on the phone, logging out removes them

## Log

- 2026-12-29, warehousing developer: Release 2 is written, with 13 more tables. All sellers' and warehouse pages are on the web and in the app.
- 2026-12-29, warehousing developer: Release 1 is written: backend, web panel, Vendor app and admin pages. The migration has not run on any database. Do not deploy the code without it: `/warehousing` and its job would fail, and the Vendor app asks `/warehousing` when it opens.
- 2026-12-23, Ankit: created this file from the state of the code.

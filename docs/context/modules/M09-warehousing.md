# M09: Warehousing & Fulfilment

Owner: Dev 3 · Folder: `warehousing` · [Spec](../../modules/M09-warehousing.md)

**Status:** In progress. Release 1 is written, on `feature/M09-F01-warehousing-release-1`. It has not run on a real database.

## Done

- Contracts in `shared/contracts/warehousing`, 21 tables in `warehousing.prisma`, and the API under `/warehousing/partner` and `/warehousing/admin`
- Storage contracts with an online deposit, arrivals, bins, stock with movements, orders with CSV import, picking, packing, dispatch, returns and count tasks
- `stock.ts` is the only file that changes stock. Every scan has a number of its own (`scanId`) and counts once, also when a phone sends it again
- Job `warehousing.sweep`, every minute: old quotes, waiting orders and the daily measuring of reserved places
- Web panel `/vendor/warehousing`: the seller's pages, and all pages of a warehouse, with QR labels for bins and parcels
- Vendor app: invitations, registering a warehouse, arrivals, picking, packing, dispatch, stock and put-back. Without internet, scans of arrivals and picking wait on the phone and are sent in order
- Admin panel: warehouses (approve, add one of Infinity), contracts, stock and movements, partner sign-ups and papers
- Unit tests of the rules and of whole journeys through the API, and of the app's rules

Tried in a browser on 2026-12-29 with the real API code and a database in memory: from the registration to a delivered hand-over, with a lost connection, a wrong bin, a short delivery and a cancelled order.

## In progress

- Nothing

## Next

- Apply the migration `20270107090000_warehousing` to `infinity_dev`, then try it there
- Let GitHub run `warehousing.int.test.ts`: it checks the locks with many requests at once, and has never run
- Try the app on a phone: the camera, a Bluetooth scanner, and a real loss of connection
- Invoices for storage and orders. Nobody is charged for these yet

## Blocked

- The PM must approve the flows and the two answered [open questions](../../modules/OPEN_QUESTIONS.md)
- The head must review the shared changes: the tables, and payments for partners in core
- A seller cannot withdraw a returned deposit: core has no withdrawals for partners. It stays in the balance and can pay the next deposit
- If the login ends while scans wait on the phone, logging out removes them

## Log

- 2026-12-29, warehousing developer: Release 1 is written: backend, web panel, Vendor app and admin pages. The migration has not run on any database. Do not deploy the code without it: `/warehousing` and its job would fail, and the Vendor app asks `/warehousing` when it opens.
- 2026-12-23, Ankit: created this file from the state of the code.

# M09: Warehousing & Fulfilment

Folder: `warehousing` · Reference: CAT-008 · Owner: Dev 3

**Roles:** Seller/Brand, Warehouse manager, Picker/Packer, Dispatch, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M09-F01 | Storage | Short-term and Long-term Storage | ☐ |
| M09-F02 | Inventory Management | Stock Receiving, Tracking | ☐ |
| M09-F03 | Fulfilment | Pick, Pack, Dispatch | ☐ |
| M09-F04 | Dark Store | Hyperlocal Order Fulfilment | ☐ |
| M09-F05 | E-commerce Fulfilment | Marketplace Seller Fulfilment | ☐ |
| M09-F06 | B2B Warehousing | Bulk Goods Storage | ☐ |
| M09-F07 | Cold Storage | Temperature-controlled Storage | ☐ |
| M09-F08 | Packaging | Product Packaging, Labelling | ☐ |
| M09-F09 | Returns | Reverse Logistics | ☐ |
| M09-F10 | Distribution | Regional and City Distribution | ☐ |
| M09-F11 | Warehouse Rental | Space and Rack Rental | ☐ |
| M09-F12 | Inventory Audit | Stock Counting and Reconciliation | ☐ |
| M09-F13 | Transportation | Warehouse-to-Store Movement | ☐ |
| M09-F14 | Order Management | Order Processing and Allocation | ☐ |

## Main flow

Not given in the brief. Release 1 follows the PRD (Draft 1.0). **The PM still has to approve it.**

- **Contract:** `enquiry` → `quoted` → `active` → `notice_given` → `ended`. Also `declined` and `suspended`.
- **Arrival:** `planned` → `arrived` → `checking` → `put_away` → `closed`. Also `difference_found`, `rejected` and `cancelled`.
- **Order:** `received` → `allocated` → `picking` → `packed` → `dispatched` → `delivered`. Also `on_hold`, `cancelled`, `returning` and `return_closed`.

One move is not in the PRD: `difference_found` → `checking`, when the seller asks for a recount.

## Release 1: what is built

It covers M09-F01, F02, F03 and F14. No box is ticked until it has run on a real database.

- **Who.** One partner login. A person can be a seller, run a warehouse, or work in one: owner, manager, picker or packer, dispatch. An admin approves each partner warehouse after the papers of its owner.
- **Contract.** The seller asks for pallet places in a zone, and gets a quote that holds the space for 7 days. The contract starts when the deposit is paid. Notice, then the end, only when all bins are empty; the manager may keep what is owed and says why. The rest goes to the seller's Infinity balance.
- **Arrival.** Counted by scan, with batch, expiry and a photo of damage. When the count differs or something is damaged, the seller has 24 hours to accept it or ask for a recount. Then the warehouse can go on with its count. Goods count as stock only when they are in a bin.
- **Stock.** It is always the sum of its movements. What can be sold is what is there, less what is reserved, damaged, blocked or expired.
- **Order.** Typed in, or a CSV file with up to 300 rows. The same order from the same channel is saved once. Stock is reserved in the nearest warehouse that has all of it, the earliest expiry first. Without enough stock the order waits on hold and is tried again by itself.
- **Picking.** The bin and the product are scanned. A missing item puts the order on hold and asks a manager to count the bin.
- **Packing.** Every item is scanned again. A weight more than 20% off (with 500 g for the box) has to be confirmed.
- **Dispatch.** Parcels are scanned onto a list. The number counted with the carrier has to match.
- **Cancelled or returned.** Each item goes back into a bin by scan. A seller can cancel until picking starts; after that the warehouse does.

## Release 2: what is built

The rest of the features, as far as they need nothing from outside this module.

- **Invoices.** One for each contract and month, written by itself: places × days, units received, orders, further items and packing jobs. Each number opens the events behind it. The seller pays from the balance, or online on the web. The money goes to the partner's balance; for a warehouse of Infinity it stays with Infinity. A contract ends only when everything is billed; what is open can be kept from the deposit.
- **Stock and orders.** A message when a product runs low, and safety stock that is kept out of the number for other shops. An order that no single warehouse can fill is split over several, when the seller allows it.
- **Returns (F09).** Each item is graded with a photo. What can be sold goes back into stock. The seller decides about the rest within 7 days: repair, send back or dispose. Without an answer the seller's own rule applies. A hygiene item that was opened is never sold again. A parcel nobody knows gets a case number.
- **Counting (F12).** Nobody sees the expected number. A difference is counted again by another person, and a manager approves it. The bins are locked meanwhile. The seller sees the result.
- **Moving goods (F10, F13).** From one warehouse to others, with vehicle, driver and seal. The other end counts what came: received, refused or lost. Goods on the road cannot be sold.
- **Bulk goods (F06).** The seller releases chosen batches to a person named before. The gate checks that person.
- **Packing jobs (F08).** Gift sets and labels. The seller approves a photo and a price first. A new label can never change the expiry date.
- **Cold rooms (F07).** A temperature range for each zone, readings typed in or sent by a sensor (`POST /warehousing/sensors/readings`, header `X-Sensor-Key`), alarms, and goods that are blocked until a manager has checked them.
- **Renting (F11).** A hall or racks without our team: photos, rules, a visit, named people, and a condition report at the start and the end.
- **Pick shelves (F04).** Shelves close to packing, with a list of what to fill up.

Decisions of the developer, for the PM to approve:

- A blocked batch is blocked in every warehouse.
- A transfer costs no handling fee.
- More places in a running contract are given at once, at the rate of the contract.
- There is no higher rate for a rental that lasts too long.

## Not built

- Dark stores for Grocery (F04): orders of the Grocery module and a promised time. Modules must not import each other, so this needs a shared way first
- Orders by API. CSV files work
- Real temperature sensors: the address for them is ready, but none was tried
- GST on invoices, and a commission for Infinity
- Reading a product barcode with the camera: it is typed or scanned with a Bluetooth scanner. The camera reads QR codes, as on our bin and parcel labels
- Paying online in the phone app: it pays from the balance. Cards and UPI are on the web

## Suggested data

Warehouse, Zone, Rack/Bin, StockItem, InboundReceipt, PickList, PackOrder, Dispatch, StorageContract, Invoice

## Technical notes

- Bin/rack level location tracking and stock accuracy (cycle counts and reconciliation).
- Cold storage needs temperature sensor integration and alerting.
- Billing based on space and time (storage fee) plus per-order fulfilment fee: needs metered billing.
- Seller integrations via API or CSV; design idempotent order-import jobs.

## Revenue

Storage fees, fulfilment fees, picking/packing charges, inventory management subscriptions.

## Open questions

- Is WMS functionality needed in MVP or only order-level tracking?
- Warehouse operator (our own staff vs partner warehouses) affects roles and permissions.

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

## Not in Release 1

- Invoices. The rates are in the contract and the reserved places are measured each day, but nobody is charged for storage or orders yet
- An order split over two warehouses, orders by API, and messages about low stock
- Reading a product barcode with the camera: it is typed or scanned with a Bluetooth scanner. The camera reads QR codes, as on our bin and parcel labels
- The seller's pages in the phone app: they are on the web
- F04 to F13, apart from the returns above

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

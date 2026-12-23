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

Not given in the brief. Agree it with the PM before building.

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

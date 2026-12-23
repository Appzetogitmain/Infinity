# M12: Laundry & Lifestyle

Folder: `laundry` · Reference: CAT-020 · Owner: Dev 2

**Roles:** Customer, Laundry partner, Pickup/delivery agent, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M12-F01 | Laundry | Washing, Drying, Folding | ☐ |
| M12-F02 | Dry Cleaning | Professional Garment Cleaning | ☐ |
| M12-F03 | Ironing | Steam Ironing, Pressing | ☐ |
| M12-F04 | Shoe Cleaning | Shoe Washing and Polishing | ☐ |
| M12-F05 | Bag Cleaning | Handbag and Backpack Cleaning | ☐ |
| M12-F06 | Carpet Cleaning | Carpet and Rug Cleaning | ☐ |
| M12-F07 | Curtain Cleaning | Curtain Washing | ☐ |
| M12-F08 | Sofa Cleaning | Upholstery Cleaning | ☐ |
| M12-F09 | Home Linen | Bedsheet and Blanket Cleaning | ☐ |
| M12-F10 | Laundry Pickup | Home Pickup and Delivery | ☐ |
| M12-F11 | Premium Garment Care | Delicate Garment Treatment | ☐ |
| M12-F12 | Subscription Laundry | Weekly and Monthly Plans | ☐ |
| M12-F13 | Alterations | Tailoring and Clothing Alterations | ☐ |
| M12-F14 | Lifestyle Concierge | Errands and Personal Assistance | ☐ |
| M12-F15 | Wardrobe Services | Wardrobe Organization | ☐ |

## Main flow

Not given in the brief. Agree it with the PM before building.

## Suggested data

Order, GarmentItem (tag/QR), PickupSlot, Partner, Plan, Subscription, Invoice, Concierge task

## Technical notes

- Per-garment tagging (QR/barcode) for tracking and damage claims.
- Pickup and delivery slot management with agent routing.
- Subscription plans with garment quotas and rollover rules.
- Damage/loss claim workflow with photo evidence.

## Revenue

Per-order service charges, partner commission, subscription packages.

## Open questions

- Is pricing per item, per kg or both?
- Lifestyle concierge: scope and who fulfils non-laundry errands?

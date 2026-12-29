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

From the operating guide of the business (SOW 20, V1.0, 2026-12-29):

1. The customer chooses a shop or is matched, says what it is and when, and sees an estimate.
2. The shop accepts. A captain, a rider of the shop or the customer brings the bags. Every handover is confirmed by a code or by checking the labels.
3. The shop weighs, tags and inspects. If the price, the work or the date is different, the customer has to say yes first. No answer is never a yes.
4. After the yes, and payment or agreed cash, the shop works, checks and packs, and counts every piece.
5. The bags go back. After the time for complaints the order is complete and the shop's money is free.

Work at the customer's home has a start code in place of bags.

## What is built

All 16 services of the guide in the Customer, Vendor and Captain apps and the admin panel. See [the status list](LAUNDRY_IMPLEMENTATION_STATUS.md) and [open tests](LAUNDRY_PENDING_TESTS.md).

| Part | Where |
|---|---|
| Rules, prices and API | `backend/src/modules/laundry`, contracts in `shared/contracts/laundry` |
| Tables | `backend/prisma/schema/laundry.prisma` |
| Apps | `src/modules/laundry` in each app; captain requests also in `src/delivery` of the Driver app |
| Admin | `frontend/src/modules/laundry` |
| Sample shops | `backend/src/modules/laundry/seed.ts`: three shops in Indore, names ending in "(Sample)" |

The quantities in the code are thousandths: 6400 is 6.4 kg.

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

Answered by the guide, see [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md). What the business still has to decide is at the end of [the status list](LAUNDRY_IMPLEMENTATION_STATUS.md#to-be-decided-by-the-business).

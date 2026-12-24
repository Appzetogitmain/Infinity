# M03: Grocery & Daily Needs

Folder: `grocery` · Reference: CAT-003 · Owner: Dev 3

**Roles:** Customer, Store/dark-store manager, Picker, Delivery partner, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M03-F01 | Fruits | Fresh Fruits, Seasonal Fruits, Imported Fruits | ☐ |
| M03-F02 | Vegetables | Fresh Vegetables, Organic Vegetables | ☐ |
| M03-F03 | Dairy | Milk, Curd, Paneer, Butter, Cheese | ☐ |
| M03-F04 | Bakery | Bread, Pav, Buns, Toast | ☐ |
| M03-F05 | Staples | Rice, Wheat, Atta, Dal, Pulses | ☐ |
| M03-F06 | Cooking Essentials | Oil, Ghee, Spices, Salt, Sugar | ☐ |
| M03-F07 | Packaged Food | Biscuits, Snacks, Breakfast Items | ☐ |
| M03-F08 | Beverages | Water, Juice, Soft Drinks | ☐ |
| M03-F09 | Household | Cleaning Products, Detergents, Tissue | ☐ |
| M03-F10 | Personal Care | Soap, Shampoo, Toothpaste | ☐ |
| M03-F11 | Baby Needs | Diapers, Baby Food, Baby Care | ☐ |
| M03-F12 | Pet Essentials | Pet Food, Pet Accessories | ☐ |
| M03-F13 | Organic Grocery | Organic Fruits, Vegetables, Grains | ☐ |
| M03-F14 | Subscription Grocery | Daily, Weekly and Monthly Grocery Packs | ☐ |

## Main flow

Store Selection → Product Selection → Quantity → Substitution Preferences → Delivery Slot → Payment → Order Tracking

## Suggested data

Store, Catalog/SKU, Inventory, Cart, Order, Substitution, DeliverySlot, Subscription, Pincode serviceability

## Technical notes

- Real-time stock per store/dark store; stock must decrement at order placement and be released on failure.
- Serviceability by pincode/geo-fence is needed before listing products.
- Substitution preferences must be captured per order line.
- Subscription (daily/weekly/monthly) needs recurring billing and skip/pause logic.

## Revenue

Product margin where inventory is owned, merchant commission, delivery charges, subscriptions.

## What is built

Only the admin screens, without data. The API is not started.

## Open questions

- Quick commerce promise: 10-min or scheduled slots? This drives architecture.
- Owned inventory (margin) vs marketplace merchants: both in MVP?
- Catalog source: vendor CSV upload, API sync or manual entry?

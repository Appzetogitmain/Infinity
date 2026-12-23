# M02: Food & Dining

Folder: `food` · Reference: CAT-002 · Owner: Dev 3

**Roles:** Customer, Restaurant owner, Delivery partner, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M02-F01 | Restaurant | Dine-in, Table Booking, Food Ordering | ☐ |
| M02-F02 | Fast Food | Burgers, Pizza, Sandwiches, Wraps | ☐ |
| M02-F03 | Indian Food | Gujarati, Punjabi, South Indian, North Indian, Rajasthani | ☐ |
| M02-F04 | Chinese Food | Noodles, Manchurian, Fried Rice | ☐ |
| M02-F05 | Street Food | Pani Puri, Dabeli, Pav Bhaji, Chaat | ☐ |
| M02-F06 | Bakery | Cakes, Pastries, Bread, Cookies | ☐ |
| M02-F07 | Sweets | Mithai, Namkeen, Desserts | ☐ |
| M02-F08 | Beverages | Tea, Coffee, Juices, Shakes | ☐ |
| M02-F09 | Cloud Kitchen | Online Food Ordering, Scheduled Delivery | ☐ |
| M02-F10 | Catering | Wedding, Corporate, Birthday Catering | ☐ |
| M02-F11 | Tiffin Services | Daily Meals, Monthly Tiffin, Office Tiffin | ☐ |
| M02-F12 | Corporate Food | Office Meals, Industrial Canteen | ☐ |
| M02-F13 | Special Diet | Jain Food, Vegan Food, Diet Meals | ☐ |
| M02-F14 | Party Orders | Bulk Orders, Party Packages, Custom Menus | ☐ |

## Main flow

Restaurant Selection → Menu → Customization → Cart → Delivery/Pickup/Dine-in → Payment → Order Tracking

## Suggested data

Restaurant, Menu, MenuItem, Modifier, Cart, Order, OrderItem, Delivery, TableBooking, Coupon

## Technical notes

- Menu customization (modifiers, add-ons) and Jain/Vegan dietary tags must be modelled on MenuItem.
- Table booking needs slot inventory per restaurant to avoid double booking.
- Order state machine must handle restaurant reject/timeout and partial refunds.
- Sponsored listings change ranking; keep ads flag separate from organic ranking.

## Revenue

Restaurant commission, delivery charges, sponsored listings, advertising, subscription.

## Open questions

- Is cloud kitchen a separate brand entity under one restaurant?
- Delivery: own fleet or aggregator partners?
- Refund and cancellation policy by order stage?

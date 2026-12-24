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

## What is built

The API works and is tested. Customers can order in the Customer app. Restaurants register and run their orders and menu in the Vendor app (`apps/vendor-app/src/modules/food`). The driver app is not connected yet: until it is, an order can be marked ready but not delivered.

**Customer app** (`apps/customer-app/src/modules/food`). The Food card on the home page opens it.

- The first page: the address and a greeting on purple, search with "Veg Mode", cuisine circles, "Popular Dishes" and "Pocket Friendly" rows to add a dish at once, and the restaurants with filters (fast, pure veg, open, nearest). The dish rows are built on the phone from the menus of the first 6 open restaurants; the API has no dish feed, ratings or original prices yet.
- Search finds restaurants and, from the menus already read, dishes. "View All" shows every dish of a row. Placing an order shows an "Order placed!" page before tracking.
- The restaurant page: photo on top, a search row with "Veg Only" and category chips that stays in view, categories that fold, and a "Menu" button that lists them. Tapping a dish shows it with its sizes and add-ons. One cart holds dishes from one restaurant.
- The layout of these screens lives in the module (`parts.tsx`), not in `src/kit`, so other modules keep their look.
- Coupon, tip, note, cutlery and the full bill from the server. Payment is cash on delivery.
- Order tracking (the page asks the server every 10 seconds), the delivery code, calling the restaurant or driver, cancelling and ordering again.
- Addresses and the cart are saved on the phone only. There is no map, so a new address uses the place where the customer is standing.

**Admin panel** (`frontend/src/modules/food/admin`). All Food pages work with the API, except these, which show the "Screen only" notice:

| Page | Needs |
|---|---|
| Notifications, push messages, notification templates | `core/notifications` |
| Refunded payments, payment gateway settings | `core/payments` |
| Restaurant and partner settlements, cash collection, cash reconciliation | Payout tables |
| Partner documents, restaurant documents, sign-up documents | File upload |
| Live map, delivery zones | `core/location` |
| Ratings and reviews, support tickets, enquiries, complaints, order help | `core/reviews` and support tables |
| Bulk orders, combos, item brands, Store 99, banners, cashback, refer and earn, support deposit | New Food tables |
| Admin users and roles | `core/auth` |

- Reports count delivered orders. Payouts are not recorded, so "earned" amounts do not go down when someone is paid.
- Customers can be seen but not blocked here, because the account belongs to the whole app.
- Texts from the CMS, Business Setup and Brand pages are saved and can be read at `/content/:key`. No app shows them yet.

Contracts: `shared/contracts/food`. Everything below is under `/api/v1/food`.

| Who | Can do | Path |
|---|---|---|
| Customer | Find restaurants, categories and offers, see the menu, price a cart, order, follow and cancel | `/restaurants`, `/categories`, `/offers`, `/quote`, `/orders` |
| Anyone | Read the texts the admin saved | `/content/:key` |
| Restaurant owner | Register, set hours, breaks and radius, manage the menu, handle orders | `/partner/restaurants` |
| Driver | See orders within 10 km, accept one, deliver it with the customer's code | `/driver/offers`, `/driver/orders` |
| Admin | Approve restaurants, items and add-ons; manage categories, coupons, commission, fees, texts and orders; see reports and customers | `/admin/...` |

**Order flow**

```
created → confirmed → preparing → ready_for_pickup → reached_pickup → picked_up → reached_drop → delivered
```

- `preparing`, `reached_pickup` and `reached_drop` can be skipped.
- It can end in `cancelled_by_customer`, `cancelled_by_restaurant` or `cancelled_by_admin`. Nobody can cancel after `picked_up`.
- An order that the restaurant does not answer within 15 minutes is cancelled.
- `delivered` needs the 4-digit code from the customer's app. Five wrong codes lock it for 10 minutes. An admin cannot skip it.

**Rules**

- The server reads every price from the menu. The app sends the total the customer saw, and the order is refused if it changed.
- New items and add-ons wait for an admin. A change to an approved one also waits, and the approved version is sold until then. In stock and out of stock works at once.
- An approved restaurant cannot change its name, address or licence numbers itself.
- GST is worked out on the price before the coupon. Commission is charged on the food without GST. Only the total is rounded to a whole rupee.
- Coupons are made by the admin and paid for by the platform.
- Commission, driver pay and cancellation rules are copied onto each order, so a later change does not affect it.
- Distance is an estimate: a straight line × 1.4. Road distance needs `core/location`.
- **All fees and the GST rate start at 0.** The admin must save them with `PUT /admin/settings` before real orders. GST on the platform fee starts at 18%.
- **Rates chosen on 23 December 2026:** 5% GST on food, ₹5 platform fee, and a delivery fee of ₹25 up to 3 km, then ₹6 per km. They are saved on `infinity_dev` only. An admin must save them again on the live site, on the "Delivery & Platform Fees" page. The pay of the delivery partner is not decided and is still 0.

**Not built yet**

- Online payment, wallet and refunds, and paying out restaurants and drivers. Orders are cash on delivery. Each order records who should get what, but no money is moved.
- Notifications. The apps must ask for new orders.
- Delivery zones and surge fees, live tracking, document upload, ratings, search by dish filters.
- Combos, buy one get one, free gifts, the 99 store, scheduled, bulk and party orders.
- Dine-in, table booking, pickup, catering and tiffin plans.
- Taking an accepted order back from a driver.

## Open questions

The code follows the team's existing food product for these until they are answered: delivery by our own approved drivers, and customers can cancel until the food is packed, with limits the admin can set. A cloud kitchen has no special handling.

- Is cloud kitchen a separate brand entity under one restaurant?
- Delivery: own fleet or aggregator partners?
- Refund and cancellation policy by order stage?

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

- The categories on the first page are all shared ones that are switched on, also those without a dish. What an admin changes shows at once on an open page (`/changes`).
- The first page: the address and the search with "Veg Mode", which stay in view, a strip of banners (our own first, then those of the admin), the categories, up to 16 open restaurants as "Recommended for you", and all restaurants that deliver here. The "Filters" button beside the title of the list opens the order of the list and the filters. While a filter is on, only the list shows.
- "Under ₹150" lists dishes below that price under the name of their restaurant, at most 60. "Dining" lists the restaurants that take table bookings, above them the tables this customer booked. "Book table" opens one with the menu card, photos and details that the restaurant added for dining (nothing from its delivery menu), where the customer picks the guests (up to the seats of the restaurant), the day and a time on the clock of the phone; the page then says whether a table is free. "Orders" has the food orders and the table bookings; a bill that waits stands at the top with a Pay button. After paying, the visit can be rated.
- Search finds restaurants and, from the menus already read, dishes. "View All" shows every dish of a row. Placing an order shows an "Order placed!" page before tracking.
- The restaurant page: the name and details on plain white without the cover photo, a search row with "Veg Only" and category chips that stays in view, categories that fold, and a "Menu" button that lists them. Tapping a dish shows it with its sizes and add-ons. One cart holds dishes from one restaurant.
- The screens use the module's own red and grey colours (`parts.tsx`), drawn with `makeLook` from `src/kit/look.tsx`.
- Delivery, or takeaway: the customer collects the food, and the restaurant marks the order as delivered.
- Coupon, note, cutlery and the full bill from the server. The server can take a tip, but the app does not ask for one. Payment is online (Razorpay, through the wallet), from the wallet or cash on delivery.
- Order tracking (`Track.tsx`): a grey map with the rider on the road, and a card with the state, the minutes left and the rider. Pulling the card or the page down stretches the map, scrolling down shrinks it, and it settles in one of the two. The map itself is moved and zoomed with the fingers. The page asks the server every 10 seconds. Also the delivery code, calling the restaurant or driver, and cancelling (behind the three dots). A takeaway has no rider: the map shows the restaurant, with a button for directions, the order number to say there and the minutes until the food is ready. A finished order has a page without a map, with the rating and "Order again".
- `GET /orders/:id` gives the customer `track` while the order is not finished: the last place of the rider (not older than 10 minutes), the leg, the road and the minutes left. The road is asked from Google once per leg, and again only when the rider leaves it, at most six times (`track.ts`).
- Addresses and the cart are saved on the phone only. The first address is the place on the home page of the app: where the phone is, or what the customer picked there.

**Admin panel** (`frontend/src/modules/food/admin`). All pages work with the API, except "Application Support Deposit", which shows the "Screen only" notice because nobody has said what it is for. These pages save, but what they save has no effect yet:

| Page | Missing |
|---|---|
| Cashback, Refer & Earn | A customer wallet |
| Combo Offers | A place in the Customer app and in the cart |
| Push messages and the push, SMS and mail columns of Notification Templates | Keys. Messages go to an inbox in the API that no app shows yet. |
| Payment gateway settings | Only shows whether the keys are saved; orders are cash on delivery |
| Store 99 name, text and banner | The Customer app shows its own words. The on/off switch and the price ceiling do work. |
| Admin users and roles | Roles are stored, but no route checks them |

- Delivery Zones: once one zone is on, an address outside every zone has no restaurants and no dishes, the app says "Service not available in your area", and the server refuses a delivery there. A takeaway and a table booking are allowed. Without an active zone everywhere is served.
- "Bulk Orders" has its own rules: above a number of items or an amount, the restaurant must approve the order in time.
- An admin can add, change and delete a restaurant. One with orders or payments cannot be deleted, only banned or switched off.
- Reports, payments and the finance pages are worked out in the database over all matching orders (`finance.service.ts`), with days in Indian time.

- "Banners & Sliders", "Item Brands", "Store 99" and "Ratings & Reviews" work. An admin adds banners (a picture from their computer, the words on it and what a tap opens), makes brands and puts dishes under them, marks dishes for the 99 Store or as recommended, and hides a review, which also takes it out of the restaurant's rating. The words on a banner need migration `20261224170000_food_banner_words`. Customers read active brands at `/brands`.
- Reports count delivered orders and show what was earned. That does not go down when someone is paid: paid and due amounts are on the settlement pages.
- "Restaurant Settlements" and "Cash Reconciliation" work. They need migration `20261224200000_food_payouts`. The app moves no money: an admin pays a restaurant outside it and records that here.
  - A restaurant is due what its delivered orders earned (`restaurantPaise`) less the payouts recorded.
  - A captain's cash and pay are not here: a delivered order books both into the captain wallet (Global > Captain Wallet).
  - A payout cannot be more than what is due, unless the admin allows more and writes a note.
  - Entries (`food_payouts`) are never changed or deleted. A wrong one is taken back by a new entry with the same amount below zero, once.
  - Cash Reconciliation shows, for a range of days in Indian time, the orders delivered, cash collected, cash handed in, payouts and the platform's share, day by day, and how everyone stood when the last day ended.
- Customers can be seen but not blocked here, because the account belongs to the whole app.
- Texts from the CMS, Business Setup and Brand pages are saved and can be read at `/content/:key`. No app shows them yet.

Contracts: `shared/contracts/food`. Everything below is under `/api/v1/food`.

| Who | Can do | Path |
|---|---|---|
| Customer | Find restaurants, categories and offers, see the menu, price a cart, order, follow and cancel | `/restaurants`, `/categories`, `/offers`, `/quote`, `/orders` |
| Anyone | Read the texts the admin saved | `/content/:key` |
| Restaurant owner | Register, set hours, breaks and radius, manage the menu, handle orders | `/partner/restaurants` |
| Driver | See orders within 10 km, accept one, deliver it with the customer's code | `/driver/offers`, `/driver/orders` |
| Admin | Approve restaurants, items and add-ons; manage categories, coupons, commission, fees, texts and orders; see reports and customers; record payouts and cash handed in (`/admin/payouts`) | `/admin/...` |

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
- GST is worked out on the price before the coupon. Commission is charged on the food without GST. Nothing is rounded to a whole rupee: the total has its paise.
- Coupons are made by the admin and paid for by the platform.
- Commission, driver pay and cancellation rules are copied onto each order, so a later change does not affect it.
- Distance is an estimate: a straight line × 1.4. Road distance needs `core/location`.
- **All fees and the GST rate start at 0.** The admin must save them with `PUT /admin/settings` before real orders. GST on the platform fee starts at 18%.
- **Rates chosen on 23 December 2026:** 5% GST on food, ₹5 platform fee, and a delivery fee of ₹25 up to 3 km, then ₹6 per km. They are saved on `infinity_dev` only. An admin must save them again on the live site, on the "Delivery & Platform Fees" page. The pay of the delivery partner is not decided and is still 0.

**Dining** (`backend/src/modules/food/dining*.ts`, contract `shared/contracts/food/dining.ts`)

- Dining is locked until the owner sends a request in the Vendor app and an admin approves it under Dining List, "Dining requests". Approving asks for our commission, refusing asks for a reason that the owner sees; a refused owner can ask again.
- The owner then switches table bookings on in the Vendor app after filling in the timings and the seats. Photos, menu card, facilities and a text are optional. An admin can pause a restaurant.
- A table can start at any minute, from half an hour ahead up to the closing time, for today and six more days. A booking can be for as many guests as there are free seats. Closed days come from the opening hours. A booking holds its seats for two hours. There are only seats, no single tables.
- A booking is confirmed at once; the restaurant does not accept it, but can cancel it with a reason (decided by Ajay on 28 December 2026). States: confirmed, billed, then paid; or cancelled, or did not come.
- The owner writes the dishes with their prices on the bill; the total and the GST are worked out. The GST is one rate for every restaurant, set by an admin under Dining List, "GST on bills"; it is 5% until an admin changes it, and counts for bills made or changed after that. A bill can be corrected until it is paid. The customer opens the booking under "Orders & bookings", Bookings, "Pay bill", and chooses online (Razorpay) or their wallet; what is missing in the wallet can be added there. Or the owner marks the bill as paid at the restaurant. After any of the three the customer is asked for a rating.
- Our commission is on the total bill, with GST (decided by Ajay on 28 December 2026), at the rate the admin gave with the approval, fixed when the table is booked. An admin can change the rate later for new bookings. Paid online or from the wallet, the rest is due to the restaurant. Paid at the restaurant, the commission is due to us. Both are part of the same balance as delivered orders.
- Admin pages: Dining List, Dining Book and Dining Review/Rating.

**Not built yet**

- A refund to the card or UPI: a cancelled order that was paid goes back to the wallet. Each order records who should get what, and an admin records payouts by hand; the app itself moves no money.
- Push notifications. The apps must ask for new orders.
- Surge fees, search by dish filters.
- After ordering: chat with the rider, new delivery instructions, another address, and paying a cash order online.
- Combos in the app, buy one get one, free gifts, scheduled and party orders.
- Pickup, catering and tiffin plans. Of dining: choosing one table, a deposit, offers on the bill, ordering dishes at the table, and showing the words of the reviews to customers.
- Taking an accepted order back from a driver.

## Open questions

The code follows the team's existing food product for these until they are answered: delivery by our own approved drivers, and customers can cancel until the food is packed, with limits the admin can set. A cloud kitchen has no special handling.

- Is cloud kitchen a separate brand entity under one restaurant?
- Delivery: own fleet or aggregator partners?
- Refund and cancellation policy by order stage?

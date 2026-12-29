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

The API (`backend/src/modules/grocery`), the admin screens and the Grocery pages of the Customer app: stores, the catalog, the cart, orders and their tracking.

Saved items and ratings, the same as in Food:

- **Saved items (wishlist).** A heart on every product and store saves it for the customer (`grocery_favorites`). The Customer app shows them on the "Saved" page, which no button opens at the moment. API: `GET /grocery/favorites`, `PUT /grocery/favorites`, `DELETE /grocery/favorites/:kind/:id`, where kind is `store` or `product`.
- **Ratings and reviews.** A customer rates a delivered order once, with 1 to 5 stars and an optional comment (`grocery_reviews`). It is added to the store's `rating_sum` and `rating_count` in the same transaction; the store's rating is one divided by the other, with one decimal. API: `POST /grocery/orders/:id/review` and `GET /grocery/stores/:id/reviews` (no login). The store sends `rating` and `ratingCount`, the order sends `review`.
- A review has an `is_hidden` mark that takes it out of the list. No admin page sets it: "Seller Reviews" only lists reviews.
- The migration `20261224180000_grocery_extras` adds the two tables and the two columns.

Admin pages. All are connected, under `/grocery/admin`:

- **Sellers and catalog** (`sellers.routes.ts`): approve or reject a seller, sign-up documents, categories, and products made by an admin. A product that a seller adds or changes waits for an admin (`product-approval.ts`); customers see only approved ones.
- **Stock:** units on hand for each pack size, a low mark, a history, and a sheet to download and upload. An empty count sells without a limit.
- **Price Adjustment:** moves the price and the MRP of many products together, after a preview, and can be reverted until a newer run covers the same products.
- **Seller withdrawals:** a seller asks in the Vendor app (More > Payouts, `/partner/stores/:storeId/withdrawals`) and an admin approves, rejects or marks it paid. The money itself is paid outside the app. An admin can also record a payout made without a request on Seller Settlements, up to what is due, and take it back if it was wrong.
- **Customers:** blocking one blocks the account in the whole app, not only in Grocery.
- **Coupons:** the customer types or picks a code in the cart (`couponCode` on `/quote` and `/orders`). The platform bears it: the store's part and the commission are counted from the items. A cancelled order gives the use back.
- **Campaigns:** a product campaign sells its pack at the campaign price while it runs, and the store's part is counted from that price. A basic campaign only shows its title on the app home (`GET /grocery/campaigns`).
- **Cashback:** the best running offer is noted on the bill and goes to the customer's wallet when the order is delivered.
- A captain's cash limit and pay are in the captain wallet, Global > Captain Wallet.
- **Banners** show on the first page of Grocery in the Customer app, after the app's own first one. Best size: 1080 × 492. Without any, the app shows its own.
- **Feedback** is sent from the Customer app (Your orders) and the Vendor app (More). **Subscribers and safety reports** have an API but no app page that sends them.
- **Delivery money pages** are empty, because stores deliver their own orders.

Admin lists and reports are read from the orders, stores and customers that exist:

- **API**, all under `/grocery/admin` and for admins only: `GET /dashboard`, `GET /report` (sums of delivered orders: by store, all together, and the tax by source; plus how many orders are in each status), `GET /lists/orders?list=...` (the newest orders of one list: `all`, `delivered`, `with_delivery_partner`, `cancelled`, `cancelled_by_customer`, `payment_due`, `paid`, `cash`, `free_delivery`) and `GET /customers` (customers who ordered groceries). `from` and `to` are days in India such as `2026-12-24`, both counted in. A list gives at most 500 rows and says with `hasMore` that some were left out. The routes are in `admin-lists.routes.ts`, the queries in `reports.service.ts`, the sums in `totals.ts` and the contracts in `shared/contracts/grocery/reports.ts`.
- **Order Management:** "Assigned to Delivery" (orders a delivery partner reached the store for; empty until the delivery app is connected to Grocery), "Cancellation Requests" (orders the customer cancelled, with the reason; a customer cancels without asking, so nothing waits for an answer) and "Cancelled" (who cancelled, why and when).
- **Payments & Refunds:** all, pending (cash still to collect), successful (collected) and offline payments are lists of orders. "Refunded" lists cancelled orders that were paid online: the money is in the customer's wallet. "Payment Failed" and "Refund Pending" stay empty: a failed payment can be tried again until the order is cancelled, and a refund is booked at once.
- **Reports:** Transaction Report, Order Report, Seller Sales Report, Tax Report, and the Expense Report (delivery fees the platform waived). Money is counted from delivered orders placed in the days chosen. No GST is charged on the delivery fee, and GST on the commission is not worked out yet.
- **Customer List:** name, phone, orders, total of delivered orders and the first order date.
- **Seller Commission:** each store's rate, changed in the row with the store update (`PUT /grocery/admin/stores/:id`). A change applies to new orders only.
- "Export" on these pages saves the rows shown as a CSV file, made in the browser.

## Open questions

- Quick commerce promise: 10-min or scheduled slots? This drives architecture.
- Owned inventory (margin) vs marketplace merchants: both in MVP?
- Catalog source: vendor CSV upload, API sync or manual entry?

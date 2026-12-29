# M02: Food & Dining

Owner: Dev 3 · Folder: `food` · [Spec](../../modules/M02-food.md)

**Status:** In progress

## Done

- Food API: restaurants, menu, quote, orders, coupons, fees, reports and saved texts. Details in [the spec](../../modules/M02-food.md#what-is-built).
- Customer app: ordering with cash on delivery and order tracking.
- Every admin page except "Application Support Deposit" is connected to the API, in the same design as our other app. Some save things that no app uses yet, see [the spec](../../modules/M02-food.md#what-is-built). Reading was checked; saving was tried in a browser only on Categories.
- Vendor app: restaurant registration, orders, menu and settings. Accepting a live order is not yet tested there.
- Server for delivery partners: a restaurant can ask them again (`resend`), a driver can give an order back before pickup (`release`) and holds one food order at a time. Unit tests only.

## In progress

- Customer app: the first page of Food has a new design from ajaypanchal761. It is in the code, not yet on the live site or in a released app.

- Dining: booking a table, the bill and paying it, in the API, the Customer app, the Vendor app and the admin panel. See [the spec](../../modules/M02-food.md#what-is-built). Unit tests pass, and the screens were tried in a browser with stand-in answers. The migrations `20261229100000_food_dining` and `20261229110000_food_dining_requests` are applied to `infinity_dev`. Not yet done: nothing is deployed, `food.int.test.ts` has not run with the new tests, and no bill was paid with Razorpay.

## Next

- Dining: deploy, then try a booking and a payment on real phones. Tell the restaurant and the customer by push; now both apps ask the server
- Connect the Driver app
- Try the save, approve and delete buttons of the admin pages with a real admin login
- Say what "Application Support Deposit" is, or remove it
- Decide who pays for a coupon made by a restaurant
- Get the open questions answered

## Blocked

- Two restaurants, their 10 dishes and 2 categories are left in the shared database, because each has an order. ajaypanchal761 decides whether the orders go too.
- 3 [open questions](../../modules/OPEN_QUESTIONS.md) still need a decision. The first version uses temporary answers.
- Delivery from the apps has not been tried against a server yet

## Log

- 2026-12-29, shubhamjamliya: The Food admin menu has the heading **Finance Management**: Restaurant Commissions, Platform Rates & Fees, Delivery Fee (the old "User Side"), Restaurant Settlements and Withdrawal Requests. The pages and their addresses are the same.
- 2026-12-29, shubhamjamliya: a delivered order now books the captain's pay and cash into the captain wallet. The Food captain payout and cash collection pages are removed; `food_payouts` for drivers is no longer written by the panel.
- 2026-12-29, shubhamjamliya: Broadcast "Partners" now reaches every partner account, not only restaurant owners. Food orders are refused for a way to pay the admin switched off.
- 2026-12-29, shubhamjamliya: the captain's pay for an order comes from Global > Captain Commission once saved, with the tip on top; until then Food's own. The page **Delivery Fee Management > Delivery Men** is gone.
- 2026-12-29, shubhamjamliya: Business Setup and Brand & Contact left the Food content pages (`/food/admin/content/business-setup` and `brand` are gone): they are shared now.
- 2026-12-29, Ankit: repaired the integration tests of Food, which failed on GitHub since the 28th: they use the shared wallet (`/wallet`, `/admin/wallets`) now, and skip the request limit.
- 2026-12-28, shubhamjamliya: customers can pay a Food order from their wallet (`paymentMethod: "wallet"`). The money is taken when the order is placed and goes back to the wallet if it is cancelled. The cash limit does not apply to it.
- 2026-12-28, ajaypanchal761: Dining tried on a phone with the local API on `infinity_dev`: booking, bill, paying online (Razorpay test mode), paying at the restaurant, rating, and the commission and settlement. Paying from the wallet on a phone is not tried yet.
- 2026-12-28, ajaypanchal761: Dining: a bill can be paid online or from the wallet. `paymentMethod` of a booking has the new value `wallet`, which counts for the restaurant like `online`. `core/payments` does not say how it was paid, so `onPaid` in `dining.service.ts` finds out itself. Customer app: waiting bills no longer stand above the Dining and Orders pages; the card under Bookings has "Pay bill", and "Rate your visit" after paying.
- 2026-12-28, ajaypanchal761: Dining: a bill has dishes with prices (`items`), which the customer sees too. The restaurant no longer picks the GST: an admin sets one rate for all under Dining List, "GST on bills" (`GET` and `PUT /food/admin/dining/settings`, kept in `food_settings` under "dining"). New column `food_table_bookings.bill_items`, migration `20261231100000_food_dining_bill_items` (only adds). Without it the bookings cannot be read.
- 2026-12-28, ajaypanchal761: Dining: a booking is confirmed at once, without an answer of the restaurant. The states "requested" and "expired" and the job `food.expire-tables` are gone; an older booking that is still "requested" in the database is shown as confirmed. Customer app: "Orders & bookings" in the profile opens the Food orders and the table bookings under two tabs (`FoodOrdersPage`). Orders of other modules are not in it yet.
- 2026-12-28, ajaypanchal761: Dining: a table can be booked up to the closing time. It was up to an hour before, which looked like a wrong closing time. The message to the customer names noon and midnight.
- 2026-12-28, ajaypanchal761: Dining: a booking can be for as many guests as the restaurant has seats (it was at most 20). Lunch, dinner and the half-hour times are gone: the customer sets any time on the clock of the phone, and `GET /food/dining/:restaurantId/time` (instead of `/slots`) says whether a table is free then, or why not. New native package in the Customer app, `@react-native-community/datetimepicker`: run `npm install` and rebuild. The filter for lunch and dinner in the admin stays.
- 2026-12-28, ajaypanchal761: Customer app, the page of a restaurant in Dining (`TablePage.tsx`) no longer shows dishes and photos of the delivery menu. Without a menu card or photos for dining it says so.
- 2026-12-28, ajaypanchal761: Dining is locked for every restaurant until an admin approves its request. New: `POST /food/partner/restaurants/:id/dining/request`, `POST /food/admin/dining/:id/answer`, and three columns in `food_dining` (migration `20261229110000_food_dining_requests`, only adds, applied to `infinity_dev`). The commission is given with the approval and is now on the total bill with GST; before it was on the food only. Tried in a browser with stand-in answers.
- 2026-12-28, ajaypanchal761: Dining is built from end to end. A restaurant fills in its dining details in the Vendor app, a customer books a table, the restaurant accepts, sends the bill, and the customer pays it in the app or at the restaurant. Two new tables (`food_dining`, `food_table_bookings`); a booking is a core order of the module `food_dining`, so reports of delivered food do not count it. Dining money is added to the balance on Restaurant Settlements. The Customer app now lists only restaurants that take bookings, so its Dining page is empty until owners switch it on.
- 2026-12-26, ajaypanchal761: Customer app, Dining: "View menu" is now "Book table" and opens a new page (`TablePage.tsx`), laid out like the dining page of our other app: the name and rating on the photo, tabs for Menu, Photos and About, a sheet to pick guests, day, meal and time, and "Pay bill". The times are the same for every restaurant and are not checked with its opening hours. Nothing is sent: after picking a time the page says that booking opens soon, and the list of bills is always empty. The restaurants in Dining are cards now. Looked at in the browser preview with the development database, not checked on a phone.
- 2026-12-25, ajaypanchal761: Customer app, new first page of Food (`Browse.tsx`, `Shops.tsx`): the address and the search box stay at the top; below them one banner that comes with the app (`fresh-tasty.webp`), with the banners of the admin as further slides, and the categories, which stay under the search box; "Recommended for you" as small square boxes; the restaurants as rows with the photo at the left. All filters are behind one "Filters" button beside the title of the list. The dish rows, brands, budget and footer are gone. `banner-biryani.jpg`, `banner-tandoor.jpg` and `banner-late.jpg` are no longer used; the dark shade is out of them. A restaurant without ratings says "New". "Under ₹200" looks at 60 dishes only: with many restaurants the server has to do it. Food is one crimson now (`f` in `parts.tsx`), on a white page. The restaurant page has no cover photo and no card around the name any more, and the cart shows its parts without cards and no longer asks for a tip. The bar at the bottom has Home, Under ₹150 (`Under150.tsx`, dishes in one line under the name of their restaurant), Dining (`Dining.tsx`) and Orders. Dining shows every restaurant with its address, menu and directions: the server does not know which ones have tables, and booking a table is not built. Wishlist and Profile are gone from the bar; the hearts still save, but nothing opens the "Saved" page (`Saved.tsx`) for now. Admin: a picture for "All" on the Categories page, and a saved, changed or deleted category shows there at once. The app shows what an admin changes at the same moment: it keeps one question open (`/food/changes`) that the server answers. A change made through another server, such as a developer's PC, shows within 15 to 30 seconds, except banners and dish names. Categories without a dish show too, on the live site from the next deploy. Most Food data is deleted, see the log of [Deployment and databases](../deployment.md); `npm run db:import` with the old catalogue file would bring it back.
- 2026-12-25, shubhamjamliya: new `POST /food/partner/restaurants/:restaurantId/orders/:id/resend` and `POST /food/driver/orders/:id/release`; orders carry `askedAt`. A driver with an unfinished food order gets no offers and `HAS_ORDER` on accept. One who gave an order back is not offered it again. A driver can still hold one food and one grocery order at once. No database change; `npm run test:integration` was not run.
- 2026-12-24, shubhamjamliya: all Food admin pages have the design of our other app, and the dashboard has its coloured boxes. New API files, all under `/food/admin`: `people`, `marketing`, `notifications`, `order-desk`, `menu-admin`, `restaurants` and `finance` (`*.routes.ts`). Five migrations that only add are applied to the development database: `20261226100000_food_bulk_orders`, `..101000_food_combos`, `..102000_food_document_details` and `..105000_food_marketing`, with `20261225120000_food_category_approval` before them. The Store 99 switch and price ceiling now apply to customers. Saved but without effect yet: cashback, refer and earn, combos, push, SMS and mail. Each page was opened in a browser with a stand-in login and read-only answers from the development database. No save, approve or delete button was tried, no real admin login was used, and the integration tests were not run.

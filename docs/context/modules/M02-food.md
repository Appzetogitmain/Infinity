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

- Customer app: live order tracking on a map, on the branch `feature/M02-food-live-tracking`. Seen in the browser preview with stand-in answers in every state, not on a phone and not with a real rider. It needs the server of the same version; with an older one the map has no rider, road or minutes.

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

- 2026-12-29, aman kuril: new tracking page in the Customer app (`Track.tsx`, `TrackMap.tsx`, `tracking.ts`), and `track` in `GET /food/orders/:id` for the customer: the rider's place, the road and the minutes left. No migration and no new package. Google gives our server key road routes now; on 25 December it refused them.
- 2026-12-29, shubhamjamliya: "Delivery Fee" is now **User Side Delivery Fee** in the admin menu. The read-only **Payment Gateway Settings** page is removed (keys are set and seen in the developer panel); its `/payment-gateway` route is still there.
- 2026-12-29, shubhamjamliya: The Food admin menu has the heading **Finance Management**: Restaurant Commissions, Platform Rates & Fees, Delivery Fee (the old "User Side"), Restaurant Settlements and Withdrawal Requests. The pages and their addresses are the same.
- 2026-12-29, shubhamjamliya: a delivered order now books the captain's pay and cash into the captain wallet. The Food captain payout and cash collection pages are removed; `food_payouts` for drivers is no longer written by the panel.
- 2026-12-29, Ankit: the integration test of the logos asks the shared `/brand` address now.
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

# M02: Food & Dining

Owner: Dev 3 · Folder: `food` · [Spec](../../modules/M02-food.md)

**Status:** In progress

## Done

- Food API: restaurants, menu, quote, orders, coupons, fees, reports and saved texts. Details in [the spec](../../modules/M02-food.md#what-is-built).
- Customer app: ordering with cash on delivery and order tracking.
- Every admin page except "Application Support Deposit" is connected to the API, in the same design as our other app. Some save things that no app uses yet, see [the spec](../../modules/M02-food.md#what-is-built). Reading was checked; saving was tried in a browser only on Categories.
- Vendor app: restaurant registration, orders, menu and settings. Accepting a live order is not yet tested there.
- Takeaway: the customer collects the order and the restaurant marks it as delivered. No delivery partner.
- Server for delivery partners: a restaurant can ask them again (`resend`), a driver can give an order back before pickup (`release`) and holds one food order at a time. Unit tests only.

## In progress

- Customer app: the first page of Food has a new design from ajaypanchal761. It is in the code, not yet on the live site or in a released app.

- Dining: booking a table, the bill and paying it, in the API, the Customer app, the Vendor app and the admin panel. See [the spec](../../modules/M02-food.md#what-is-built). Unit tests pass, and the screens were tried in a browser with stand-in answers. The migrations `20261229100000_food_dining` and `20261229110000_food_dining_requests` are applied to `infinity_dev`. Not yet done: nothing is deployed, `food.int.test.ts` has not run with the new tests, and no bill was paid with Razorpay.

- Customer app: live order tracking on a map. The server for it is live since 2026-12-29. Seen in the browser preview with stand-in answers in every state, not on a phone and not with a real rider.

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

- 2026-12-31, aman kuril: a captain with a job of any other module gets no request here and cannot accept one; core checks it ([core](../core.md)). No migration. Needs a deploy.
- 2026-12-30, shubhamjamliya: the Food **Dashboard** has a white and a dark look (button beside the bell; dark is first), in the layout of a picture Shubham gave. Three main numbers and a **+** that puts all boxes on the page; a box opens a window with only what is behind its number. Graphs: this week or months, order states, live orders, **profit and loss**, pending orders, top 5 dishes and restaurants, top zones and areas, **delivery time** and late orders (late: longer than the cooking and ride time shown at checkout), **slow restaurants**, average order value, new vs returning customers. New: `GET /food/admin/dashboard/tops`, `/dashboard/profit`, `/dashboard/trends`, no database change. Charts are drawn by hand (`boardCharts.tsx`). Seen with sample data; the new requests also ran on the development data.
- 2026-12-30, ajaypanchal761: the search box of Dining opens a page of its own (`DiningSearch.tsx`): the nearest places, "Trending around you" (most rated by guests, `trending()` in `tables.ts`) and results while typing. There is no price for two: the database has no such field. "Food served here" is gone from the restaurant's dining page, and the button for directions from the cards of Dining: it is on the restaurant's page.
- 2026-12-30, ajaypanchal761: the rating and count of a restaurant come only from reviews of orders here. `import-catalogue.ts` no longer brings ratings of the other system, and a new review shows in the open apps at once (`changed()` in `addReview`). Table reviews still count only in Dining.
- 2026-12-30, ajaypanchal761: `FoodOrdersPage` is also the History tab of the app and takes `from` and `onDeep`. Its lists are drawn in the theme of the app: a list in `Orders.tsx` or `Booking.tsx` takes its colours from `useLook()`, not from `f`. The bar at the bottom of Food has no **Orders** any more (Home, Under ₹150, Dining): past orders are in History and the profile.
- 2026-12-30, shubhamjamliya: the Delivery Zones screens look like CityFood's: a list with search and cards, **View Map**, a zone's own page, and add or edit with the details beside a full Google map (**Start Drawing**, drag corners, circle, type-ahead search, satellite) in `ZoneMap.tsx`. The key is the **Google Maps browser key** of the developer panel, else the server key (`GET /food/admin/map-key`, loader in `shell/googleMaps.ts`, shared with Rides); `infinity_dev` has only the server key. Without a key the screens, Live Map and the restaurant form draw on OpenStreetMap (`Plot.tsx`). Rides maps still ask for the browser key.
- 2026-12-30, ajaypanchal761: Delivery Zones count for the order too. The quote and the order refuse a delivery outside every active zone (`quote.service.ts`); a takeaway is allowed. The app says "Service not available in your area" on the first page, in the search and on Under ₹150. Not deployed: the live server refuses only by distance until then. Food has no zone yet, so everywhere is still served. Unit tests pass; the message was seen in the browser preview with stand-in answers.
- 2026-12-30, ajaypanchal761: a tap on the search box of Food opens a search page of its own (`Search.tsx`, route `search`): the categories first, then dishes and restaurants by name or by category. The first page no longer searches by itself; the mic and the search links of banners open the new page. No server change. Tried on an Android phone, except the mic and a banner link.
- 2026-12-30, ajaypanchal761: the category row of the first Food page ends with **See all**. It belongs to the app, so the admin does not manage it. It opens a sheet with every category, four in a row; a tap on one filters the page. Tried in the browser preview and on an Android phone.
- 2026-12-29, aman kuril: new tracking page in the Customer app (`Track.tsx`, `TrackMap.tsx`, `tracking.ts`), and `track` in `GET /food/orders/:id` for the customer: the rider's place, the road and the minutes left. A takeaway has its own words there. No migration and no new package. Google gives our server key road routes now; on 25 December it refused them.
- 2026-12-29, Ankit: the integration test of the reports no longer counts a takeaway as a delivery of the driver.
- 2026-12-29, shubhamjamliya: the admin heading "Finance Management" is now **Finance & Settlements**.
- 2026-12-29, shubhamjamliya: under **Transaction Management** the Payments and Finance & Settlements groups are gone; their six pages are buttons of their own (the two overviews are now "Payments Overview" and "Finance Overview").
- 2026-12-29, shubhamjamliya: **Commission Reports**, **Tax & GST** and **Transaction History** moved from Finance & Settlements to Reports & Analytics. The second entry "Tax Reports" (same page) is gone; `/tax-report` is now `/finance/tax`.
- 2026-12-29, shubhamjamliya: **Delivery Zones** is a button of its own under Restaurant Management; the "Zones & Pricing" group is gone. Same address.
- 2026-12-29, ajaypanchal761: merged takeaway and online payment with the shared captain pay and Payment Modes. A takeaway pays no captain, also when Global > Captain Commission is saved. The cart hides Online when the admin switches off Online **or Wallet**, because an online Food payment goes through the wallet.
- 2026-12-29, ajaypanchal761: Takeaway. The cart has a checkbox below the payment choice (`isTakeaway` in the quote and the order): no address needed, no delivery fee, tip or rider pay, and no distance limit. It goes placed, accepted, preparing, ready, and the restaurant ends it with "Order delivered" (`takeawayFlow`), without a code; an admin can too. It is never offered to a delivery partner. Paid in cash, the restaurant holds all the money, so its balance goes down by what is above its share (`forRestaurant` in `payouts.service.ts`). Every restaurant has it; there is no switch. **Deploy the server before giving out new apps**: until then the live server still offers an accepted takeaway to riders. Tried with the API on `infinity_dev` (orders F4TAXE3L delivered, F2NXRY7U cancelled, at Bhawarkua Chaat Corner), and with the screens of both apps in the browser preview, from the cart to "Order delivered" (FS4VTDER). Then on a phone with both apps, paid online, with the popup for the restaurant (FXDS9JJQ).
- 2026-12-29, ajaypanchal761: Food, cart: the payment choice stands below "To pay" and has Online (chosen at first), Wallet and Cash on delivery. Online adds the exact total to the wallet with Razorpay and then pays the order from it, so nothing changed on the server and a refused order leaves the money in the wallet. Such an order has `paymentMethod: "wallet"`, also in the admin. Paid on a phone with Razorpay in test mode (order FXDS9JJQ).
- 2026-12-29, ajaypanchal761: the total of a Food order is no longer rounded to a whole rupee, so it can be ₹272.55, also for cash. `roundOffPaise` stays in the contract for older orders and is 0 in new ones. The live site rounds until the next deploy. The two totals and the share of the platform in `food.int.test.ts` are changed by hand; that test runs on GitHub.
- 2026-12-29, ajaypanchal761: Food delivers to the place of the home page, like Grocery. A tap on the address, also in the cart, opens "Select a location" of the app. Food's own page "Your addresses" is gone from Food. Addresses saved there stay on the phone, but Food does not show them.
- 2026-12-29, ajaypanchal761: the header of the first Food page says "Infinity Food" with the delivery address below it. It showed the address twice. The pin has no coloured box any more.

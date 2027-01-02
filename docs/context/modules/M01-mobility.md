# M01: Mobility & Transport

Owner: Dev 2 · Folder: `mobility` · [Spec](../../modules/M01-mobility.md#what-is-built)

**Status:** In progress

## Done

- Taxi API: rides, parcels, outstation, scheduled rides, driver search, bids, promo codes, busy-time prices, trip cover, tips, ratings, chat, emergency alerts, help requests, invites, self-drive rental and reports. Details in [the spec](../../modules/M01-mobility.md#what-is-built).
- Admin panel: a Taxi section with prices, zones, trips, drivers, passengers, rental, money, offers and support. Admins set every fare there, including the parcel fee. Bulk uploads, deletion requests, required documents, the driver duty report, push notifications and legal pages are screens only.
- Driver app: application, refusal and new application, online switch, offers, asking for more, trip steps with both codes, giving back, chat, emergency alert, cash, earnings, withdrawals, help and invites, tried in the browser preview with a test customer
- Debug Android builds of both apps (arm64). They have not been opened on a phone yet.
- Customer app, rebuilt after the flows and look of the team's existing taxi product: ride home with services and banners, booking on a full map with near vehicles, stops and a pickup time, "set your own price", offers, a search page with bids, faster pickup and other vehicles, live ride with the road, chat, sharing by link, cancelling with a reason, payment with tip and rating, parcel in 3 steps, outstation in 2 steps, rental with a return time, trips, balance, safety, help and invites
- Share link: `/api/v1/mobility/track/<token>` shows a live ride to anyone with the link for a day. The token is in Redis only.
- Admin: own-price range, services shown in the app, banners, quick chat messages, the text under a vehicle, picture upload

## In progress

- The rebuilt Customer app, the new API parts, and the Driver app and admin additions are on `main` and on the live site since 2026-12-25. They need no migration. Whole bike rides, cash and online up to the payment, were run through the API against `infinity_dev` on 2026-12-26. Not yet with both apps on real phones.

## Next

- Review by the head: core, database, `shared/contracts` and payments changed
- Deploy the fix of the road line. Until then the live site estimates every distance and shows no road.
- Try a full ride with the Customer app on a phone too. The driver's side of a cash bike ride works on one (2026-12-26), with the customer played over the API. Still open: payment screen with the Razorpay test keys, vibration, location permission and Google Maps
- Push: the Firebase account of the server works, and pushes from real bookings reach a driver's phone ([driver app](../driver-app.md)). Customers get no push at all (driver accepted, arrived); that needs a change in `core`.
- Before a cancellation fee is switched on: an old fee is added to the next bill only when that ride ends, after the driver was asked to confirm a lower amount of cash.
- Decide whether the commission is also taken on tax and platform fee. Now the driver gets 85% of the whole bill, so also of the tax.
- Run `npm run translate` in `apps/customer-app`. The taxi screens follow the theme and are ready for the languages, but their texts are not translated yet.
- Not copied from the existing product, because they need new database columns, private file storage or native push: driver photo, vehicle colour and direction on the map, licence and Aadhaar photos for a rental (the store checks the originals), a ring while the app is closed, location of a rented vehicle while its page is closed

## Blocked

- The Razorpay webhook secret has to be saved in the developer panel. Without it a payment is not booked when the app closes before it reports back.
- The taxi settings of Indore in `infinity_dev`, so on the live site too, are **test values** since 2026-12-26: Bike, Auto and Mini Cab with ride and parcel fares, outstation for Mini Cab, a 15% commission, two kinds of goods, and a test rental store with two sample vehicles. Our admins have to set the real prices, the tax and the rental entries before customers use it. Cash and online (Razorpay test keys, no real money). No surge, airport fee, promo code or trip cover is set.
- See on a phone, on the live server, that a bike driver shows on the customer's map before a vehicle is chosen. The fix was deployed on 2026-12-26, with no bike driver online to check it.
- The admin shows OpenStreetMap until the "Google Maps browser key" is saved in the developer panel.
- Sign-up photos need an upload for drivers. The file storage in `core/media` takes files from staff only.

## Log

- 2027-01-02, aman kuril: tested customer and captain in the browser and through the API before going live, and fixed what was found; deployed the same day (`f06689c`). A scheduled ride is not given up before its time, and its waiting charge counts from the booked time. A receiver-paid parcel no longer collects old dues of the sender. A new captain does not see the chat of the one before, and a share link shows the new vehicle. Outstation respects the seats. A finished ride that waits for an online payment no longer blocks the captain's next job. The admin sees the cancellation fee. Admin pages and a real online payment were not tested.
- 2026-12-31, aman kuril: when a driver takes a ride, the other rides offered to them go to the next driver at once, instead of after the 30 seconds run out (`freeOtherOffers`). A driver with a job of Food, Grocery, Beauty or Laundry gets no rides, and the other way round ([core](../core.md)). The new integration tests have not run yet. Needs a deploy.
- 2026-12-30, shubhamjamliya: the admin maps load Google through `shell/googleMaps.ts`, shared with Food. Nothing else changed.
- 2026-12-29, shubhamjamliya: the Taxi admin menu has one heading **Finance & Settlements** (User Side Ride, Parcel and Outstation Fares, Admin Earnings) as buttons, and **Ride Commission** moved into it from Global > Captain Commission. "Rider Fee Management", "Finance & Payments" and "Reports & Analytics" (its one page was Admin Earnings again) are gone. Same addresses.
- 2026-12-29, shubhamjamliya: The passengers page is gone from the admin (All Customers and Customer Wallets cover it). The `/passengers` route is still there.
- 2026-12-29, shubhamjamliya: the ride debt limit is now the captain cash limit for every job, set in Global > Captain Wallet (`core/payments/captain-wallet.ts`).
- 2026-12-29, Ankit: the integration tests failed on GitHub because their stand-in for the settings did not know `getAppSetting`, which Payment Modes uses. Repaired; the module itself did not change.
- 2026-12-29, shubhamjamliya: an outstation trip can have its own commission (`rule.outstation.commission`, used by `priceTrip`), set in Global > Ride Commission. Without it the ride's is used.
- 2026-12-29, shubhamjamliya: **Riders: Commission** moved to Global > Captain Commission > Ride Commission. It works as before: each fare has its own commission.
- 2026-12-28, shubhamjamliya: Rides has the heading **Rider Fee Management**: the three fare pages (User Side) and **Riders: Commission**. Commission is changed only there; a new fare starts at 0. No server change.
- 2026-12-26, Aman: Google refused every road request of the taxi module, because our places also carry an address. So distances were estimated and no road was drawn, for customers and drivers. `road.ts` now sends coordinates only. A cancelled ride also takes its card off the drivers' phones. Checked with whole bike rides through the API: bids, own price, refusing, giving back, cancelling, codes, commission and wallet entries. Rides on the shared test phone left its driver a balance of -28.65 rupees.
- 2026-12-26, Aman: Razorpay test keys are saved in the developer panel and Razorpay accepts them. The six ride and parcel fares of Indore now take cash and online. No payment was made in the app yet. The Google Maps server key may now use Routes API.
- 2026-12-26, Aman: a driver on a motorcycle was missing from the customer's map until a vehicle was chosen, and Bike had the picture of a car: `nearby.service.ts` mixed up the names of our pictures and of the driver vehicles. Deployed the same day. Added the test settings for Indore: a zone of 15 km around Rajwada (the smaller first zone is switched off), vehicles, fares, goods and a rental store. Quotes were checked against `infinity_dev`; a whole ride was not.
- 2026-12-25, Aman: the zone, fleet and heat maps of the admin are real street maps (`admin/maps.ts`): Google's with the browser key of the developer panel, else OpenStreetMap. New route `GET /mobility/admin/map`, so deploy the backend with the admin.
- 2026-12-25, Aman: opened the release builds of both apps on an Android emulator with the live site: login, maps, place search and addresses work. Long addresses keep their size, and "Change pickup" shows when the pickup is outside our area.
- 2026-12-25, Aman: rebuilt the taxi screens of the Customer app and closed gaps in the Driver app and admin. `RideMap.tsx` (MapLibre) replaces `StreetMap.tsx`. New settings live in the existing JSON columns, so there is no migration.
- 2026-12-24, Ankit: corrected this page. The taxi work is merged and its migration is on `infinity_dev`.
- 2026-12-24, Aman: merged `main` into the branch, with the Food and Grocery work. `20261224160000_mobility_and_payments` also applies after the newer migrations that the development database already has. Booking a ride from the new home page works in the browser preview. Run `npm install` in `apps/customer-app` and rebuild.
- 2026-12-24, Aman: tried the whole Driver app and built both Android apps. The taxi tests no longer switch off the drivers of other test files.
- 2026-12-24, Aman: built the taxi module for the backend, both apps and the admin panel, following the team's existing taxi product. It needs a review and a migration before anyone else can use it.

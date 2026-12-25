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

- The rebuilt Customer app, the new API parts, and the Driver app and admin additions are on `main`, not deployed yet. They need no migration. They were tried against made-up answers (the Customer app also on an Android emulator), not yet against the real backend and database or on a real phone.

## Next

- Review by the head: core, database, `shared/contracts` and payments changed
- Deploy the backend before giving anyone an app built from `main`: the new screens call new API paths
- Try a full ride with the real backend and both apps: payment screen, vibration, location permission and Google Maps
- Test with a real Google key and Razorpay test keys
- Push notifications. Until then the apps ask the server every few seconds.
- Keep a driver who is on a food delivery out of the ride search
- Run `npm run translate` in `apps/customer-app`. The taxi screens follow the theme and are ready for the languages, but their texts are not translated yet.
- Not copied from the existing product, because they need new database columns, private file storage or native push: driver photo, vehicle colour and direction on the map, licence and Aadhaar photos for a rental (the store checks the originals), a ring while the app is closed, location of a rented vehicle while its page is closed

## Blocked

- Razorpay test keys, its webhook secret and a Google Maps server key have to be saved in the developer panel. Without them customers pay in cash or from their balance, road distance is estimated and places are chosen on the map.
- Sign-up photos need an upload for drivers. The file storage in `core/media` takes files from staff only.

## Log

- 2026-12-25, Aman: rebuilt the taxi screens of the Customer app and closed gaps in the Driver app and admin. `RideMap.tsx` (MapLibre) replaces `StreetMap.tsx`. New settings live in the existing JSON columns, so there is no migration.
- 2026-12-24, Ankit: corrected this page. The taxi work is merged and its migration is on `infinity_dev`.
- 2026-12-24, Aman: merged `main` into the branch, with the Food and Grocery work. `20261224160000_mobility_and_payments` also applies after the newer migrations that the development database already has. Booking a ride from the new home page works in the browser preview. Run `npm install` in `apps/customer-app` and rebuild.
- 2026-12-24, Aman: tried the whole Driver app and built both Android apps. The taxi tests no longer switch off the drivers of other test files.
- 2026-12-24, Aman: built the taxi module for the backend, both apps and the admin panel, following the team's existing taxi product. It needs a review and a migration before anyone else can use it.
- 2026-12-23, Ankit: the first version covers Mini Cab, Bike and Auto. Our team checks driver documents by hand. Driver sign-up is in the Driver app.
- 2026-12-23, Ankit: created this file from the state of the code.

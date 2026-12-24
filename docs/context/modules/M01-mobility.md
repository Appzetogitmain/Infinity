# M01: Mobility & Transport

Owner: Dev 2 · Folder: `mobility` · [Spec](../../modules/M01-mobility.md#what-is-built)

**Status:** In progress

## Done

- Taxi API: rides, parcels, outstation, scheduled rides, driver search, bids, promo codes, busy-time prices, trip cover, tips, ratings, chat, emergency alerts, help requests, invites, self-drive rental and reports. Details in [the spec](../../modules/M01-mobility.md#what-is-built).
- Admin panel: a Taxi section with prices, zones, trips, drivers, passengers, rental, money, offers and support. Admins set every fare there, including the parcel fee. Bulk uploads, deletion requests, required documents, the driver duty report, push notifications and legal pages are screens only.
- Driver app: application, refusal and new application, online switch, offers, asking for more, trip steps with both codes, giving back, chat, emergency alert, cash, earnings, withdrawals, help and invites, tried in the browser preview with a test customer
- Debug Android builds of both apps (arm64). They have not been opened on a phone yet.
- Customer app: booking, live ride, chat, payment, rental, balance, safety and help, tried in the browser preview with a test driver

## In progress

- All of this is on `feature/M01-taxi` and is not merged into `main` yet. The branch has the new Customer app of `main` from 2026-12-24.

## Next

- Review by the head: core, database, `shared/contracts` and payments changed
- Apply the migration `20261224160000_mobility_and_payments` to the development database, after the team agrees. It is not applied yet, so the taxi API does not work there.
- Try both apps on a phone: location permission, vibration, the payment screen and Google Maps cannot be checked in the browser preview
- Test with a real Google key and Razorpay test keys
- Push notifications. Until then the apps ask the server every few seconds.
- Keep a driver who is on a food delivery out of the ride search
- Give the taxi screens of the Customer app the themes and languages. See [customer app](../customer-app.md#next).

## Blocked

- Razorpay test keys, its webhook secret and a Google Maps server key have to be saved in the developer panel. Without them customers pay in cash or from their balance, road distance is estimated and places are chosen on the map.
- Sign-up photos need an upload for drivers. The file storage in `core/media` takes files from staff only.

## Log

- 2026-12-24, Aman: merged `main` into the branch, with the Food and Grocery work. `20261224160000_mobility_and_payments` also applies after the newer migrations that the development database already has. Booking a ride from the new home page works in the browser preview. Run `npm install` in `apps/customer-app` and rebuild.
- 2026-12-24, Aman: tried the whole Driver app and built both Android apps. The taxi tests no longer switch off the drivers of other test files.
- 2026-12-24, Aman: built the taxi module for the backend, both apps and the admin panel, following the team's existing taxi product. It needs a review and a migration before anyone else can use it.
- 2026-12-23, Ankit: the first version covers Mini Cab, Bike and Auto. Our team checks driver documents by hand. Driver sign-up is in the Driver app.
- 2026-12-23, Ankit: created this file from the state of the code.

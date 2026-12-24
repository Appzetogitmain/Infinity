# Driver app

**Status:** In progress

## Done

- Own "night drive" design: charcoal and taxi yellow colours in `src/ui.tsx`, an animated splash with sound, and a moving night city on login and home. Artwork sources are in `design/driver`.
- Field checks for licence, vehicle number and dates, prices and trip steps, with tests (`npm test`)

## In progress

These parts use the backend and work in the browser preview. The debug Android build works too, but nothing was tried on a phone yet, and the branch `feature/M01-taxi` is not merged.

- Login by phone code. The driver is remembered on the phone.
- Sign-up in 2 steps: driver and vehicle (Mini Cab, Bike, Auto). The answer comes from the admin panel, and a refused driver sees the reason and can apply again.
- Online switch. The app sends the location every 25 seconds while online.
- Ride offers with accept, ask for more and refuse, then the trip: way to the pickup in Google Maps, codes, cash, messages, giving a trip back and the emergency alert
- Trips, earnings, balance, adding money and withdrawals
- Safety, help and invites

## Next

1. Keep the location and ride offers running when another app is in front (Android foreground service). Until then the app must stay open while the driver is online, also during the way in Google Maps.
2. Push notifications and a ring for new rides. Now the app asks the server every 5 seconds and the phone vibrates.
3. Food deliveries in the same app

## Blocked

- Sign-up photos are switched off (`canSendPhotos` in `src/SignUpScreen.tsx`) until `core/media` can store files. Our team checks the papers in person.
- The client has to confirm the document list in `src/modules/mobility/vehicles.ts`
- Login on the live server needs SMS keys. Test phones from the developer panel can log in without them after the next deployment ([core](core.md))

## Log

- 2026-12-24, Aman: tried every screen in the browser preview against a local backend, and built the app for Android.
- 2026-12-24, Aman: connected the app to the backend and added rides, earnings and help. The test approval button is gone: approve drivers in the admin panel. Added a browser preview (`npm run web`, port 5176). New native packages: run `npm install` and rebuild.
- 2026-12-23, Ankit: redesigned the whole app with its own colours and splash. The login page has no logo. The Driver app no longer uses the shared purple on purpose.
- 2026-12-23, Ankit: added the Infinity Driver logo as app icon and on the login screen. Tested all screens on an Android 14 phone.
- 2026-12-23, Ankit: built login, sign-up, home and profile. The flow and field rules follow an earlier driver app. Its trip, location and ringing code will be adapted next.
- 2026-12-23, Ankit: created this file from the state of the code.

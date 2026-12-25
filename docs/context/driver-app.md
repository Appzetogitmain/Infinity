# Driver app

**Status:** In progress

The app is shown to drivers as **Infinity Captain**. Its folder, package id (`com.infinity.driver`) and internal name stay `driver`.

## Done

- Own "night drive" design: charcoal and taxi yellow colours in `src/ui.tsx`, an animated splash with sound, and a moving night city on login. Artwork sources are in `design/driver`.
- Cab, auto and bike pictures supplied by Ankit, with turning wheels on login and home (`src/Vehicles.tsx`). `design/driver/vehicles.py` cuts them out of the original.
- Home shows a map with the driver, and the pickup of an offer. Trip pages have the map on top (`map` of `Page` in `src/parts.tsx`). All other pages have the light `Header` in `src/ui.tsx`; do not add coloured header blocks.
- Field checks for licence, vehicle number and dates, prices and trip steps, with tests (`npm test`)

## In progress

These parts use the backend and work in the browser preview. On an Android phone every screen was seen with made-up answers; with the real backend only login and sign-up were tried.

- Login by phone code. The driver is remembered on the phone.
- Sign-up in 2 steps: driver and vehicle (Mini Cab, Bike, Auto). The answer comes from the admin panel, and a refused driver sees the reason and can apply again.
- Online switch. The app sends the location every 25 seconds while online.
- Ride offers with accept, ask for more and refuse, then the trip: way to the pickup in Google Maps, codes, cash, messages, giving a trip back and the emergency alert
- An offer rings until it is answered and opens over any page. It names stops, a later pickup time, outstation and parcel details.
- The trip page draws the road, shows the four parts of a trip and asks for the cash before it closes. Pages with lists can be pulled down to load again (`onRefresh` of `Page`).
- Trips, earnings, balance, adding money and withdrawals
- Safety, help and invites

## Next

1. Keep the location and ride offers running when another app is in front (Android foreground service). Until then the app must stay open while the driver is online, also during the way in Google Maps.
2. Push notifications and a ring for new rides. Now the app asks the server every 5 seconds and the phone vibrates, only while the app is open.
3. Food deliveries in the same app

## Blocked

- Sign-up photos are switched off (`canSendPhotos` in `src/SignUpScreen.tsx`) until `core/media` can store files. Our team checks the papers in person.
- The client has to confirm the document list in `src/modules/mobility/vehicles.ts`
- Login on the live server needs SMS keys, or the next deployment: then Default OTP of the developer panel, which is on, lets every phone log in without an SMS ([core](core.md))

## Log

- 2026-12-25, shubhamjamliya: the browser preview reaches a server again. It called the live address directly, which a browser refuses; now it goes through the preview's proxy, to the backend on this PC or `API_TARGET` (`web/vite.config.mjs`). Phone builds are unchanged.
- 2026-12-25, shubhamjamliya: the app is now called Infinity Captain: the name on the phone, the splash (word redrawn in `splash.webp` and `splash-still.png`, logo `design/logo/infinity-captain-logo.png`) and the messages. Python was not on this PC, so `splash.py` was updated but not run. Not built on a phone.
- 2026-12-25, shubhamjamliya: sending or checking a code stays one request however fast it is tapped. After a failed send the button waits (30 seconds, 5 when nothing answered), sending gives up after 20 seconds, and "a code was just asked for" opens the code step. Tried in the browser preview with made-up answers.
- 2026-12-25, Aman: added the missing parts of the existing driver app, in Ankit's new look. `StreetMap` takes a `road`, and `Sheet` scrolls when it is long. Tried in the browser preview with made-up answers.
- 2026-12-24, Ankit: new look with real vehicle pictures, map home, map on trip pages and a light header everywhere. `src/map.ts` and `src/StreetMap.tsx` follow the customer app's map, so fix map bugs in both. A full ride with the real backend comes next.
- 2026-12-24, Ankit: tried login and sign-up on an Android 14 phone with a backend on a PC and `infinity_dev`. Rides come next.
- 2026-12-24, Aman: tried every screen in the browser preview against a local backend, and built the app for Android.
- 2026-12-24, Aman: connected the app to the backend and added rides, earnings and help. The test approval button is gone: approve drivers in the admin panel. Added a browser preview (`npm run web`, port 5176). New native packages: run `npm install` and rebuild.
- 2026-12-23, Ankit: redesigned the whole app with its own colours and splash. The login page has no logo. The Driver app no longer uses the shared purple on purpose.
- 2026-12-23, Ankit: added the Infinity Driver logo as app icon and on the login screen. Tested all screens on an Android 14 phone.
- 2026-12-23, Ankit: built login, sign-up, home and profile. The flow and field rules follow an earlier driver app. Its trip, location and ringing code will be adapted next.
- 2026-12-23, Ankit: created this file from the state of the code.

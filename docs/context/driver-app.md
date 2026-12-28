# Driver app

**Status:** In progress

The app is shown to drivers as **Infinity Captain**. Its folder, package id (`com.infinity.driver`) and internal name stay `driver`.

## Done

- Own "night drive" design: charcoal and taxi yellow colours in `src/ui.tsx`, an animated splash with sound, and a moving night city on login. Artwork sources are in `design/driver`.
- Cab, auto and bike pictures supplied by Ankit, with turning wheels on login and home (`src/Vehicles.tsx`). `design/driver/vehicles.py` cuts them out of the original.
- Plain app text: the phone's own font (the browser preview sets a similar stack in `web/index.html`), titles 700, buttons and emphasis 600, the rest 400 or 500. No 800 or 900.
- Maps show Google's own Android map (`src/googleMap.ts`, [decision 0005](../decisions/0005-maps-and-places.md)). When it does not work, they draw Google's pictures (Map Tiles API) when the server gives a key (`GET /places/map-key`), with one session kept on the phone, and OpenStreetMap when there is no key or Google refuses (`src/tiles.ts`, `src/useTiles.ts`). "Show the way" opens Google Maps.
- Every tab has one top bar (`src/TopBar.tsx`): a greeting with the initial (drivers have no photo yet), the Online pill with its switch (green while online), the bell, and under them the white Rides | Delivery switch. Tapping the bell silences new requests and crosses it out (`src/useAlerts.ts`, remembered on the phone). Safety is in Profile and on the trip and delivery pages. The tabs are Feed, Trips or Orders, Earning and Profile.
- Home is a full map with a locate button and a slim card above it: state, time online, vehicle number, today's money, jobs today, last 7 days, and the vehicle driving while online. The map marks the driver as their vehicle seen from behind, in a blue circle: bike, auto or cab in Rides, the rider with a parcel box in Delivery (`*-back.webp`, `rider.webp`). Two fingers up tilt Google's map; the locate button lays it flat. Requests come up from the bottom in a sheet, which hides the card. On other pages they stand over the page. Either can be made small: a bar (`src/RequestBar.tsx`) then shows the pay and the seconds left, without ringing, and a tap opens it. A new request opens at full size. A Food or Grocery request shows the pay, the whole distance, the items, Pickup, Drop, Reject and Accept Order. It has no countdown or time estimate, as the server has none, and no customer name before accept. Trip pages have the map on top (`map` of `Page` in `src/parts.tsx`). The panel of a running ride can be made small (`fold`), to move and zoom the map; the next part of the trip opens it again. All other pages have the light `Header` in `src/ui.tsx`; do not add coloured header blocks.
- Field checks for licence, vehicle number and dates, prices and trip steps, with tests (`npm test`)

## In progress

These parts use the backend and work in the browser preview. On an Android phone every screen was seen with made-up answers; with the real backend only login and sign-up were tried.

- Login by phone code. The driver is remembered on the phone.
- Sign-up in 2 steps: driver and vehicle (Mini Cab, Bike, Auto). The answer comes from the admin panel, and a refused driver sees the reason and can apply again.
- Online switch in the top bar, tapped or dragged. The app sends the location every 25 seconds while online. The position comes from GPS, or from the network when GPS is slow, as it is indoors (`src/position.ts`). It cannot be switched off during a trip or delivery. Going offline first stops new positions and waits for the last one, as each of them says "online" to the server (`src/presence.ts`); send positions only through it.
- Rides | Delivery (`src/mode.ts`), tapped or swiped, remembered on the phone. Rides: passenger and outstation trips. Delivery: Food, Grocery and parcels. The bottom bar, Home, the list (Trips or Orders), Earnings and Profile show only that half, and only its requests ring. A running trip or delivery chooses its half and holds it. Delivery draws a bike whatever the vehicle. A driver with no ride service is told so in Rides only.
- Food and Grocery delivery (`src/delivery`): requests with accept and skip, one delivery at a time and none during a ride, the steps to the store and the customer with the items to check, cash and the 4-digit code, the way in Google Maps, calls, giving an order back, help requests, history, delivery pay and cash to hand in. A running delivery comes back after a restart.
- A new request plays the order sound of the developer panel in a loop (`src/orderSound.ts`; Android module `OrderSound`), with vibration, while the app is open. iPhone only vibrates.
- Ride and parcel offers with accept, ask for more and refuse, then the trip: way to the pickup in Google Maps, codes, cash, messages, giving a trip back and the emergency alert
- An offer rings until it is answered and opens over any page. It names stops, a later pickup time, outstation and parcel details.
- The trip page draws the road, shows the four parts of a trip and asks for the cash before it closes. Pages with lists can be pulled down to load again (`onRefresh` of `Page`).
- Trips, earnings, balance, adding money and withdrawals
- Safety, help and invites

## Next

1. Try a request while the app is closed (swiped away), and the position while another app is in front, on an Android phone. The card and its sound came over the home screen of a Xiaomi with Android 13 on 2026-12-26, also from real bookings, and Accept on it opens the ride. While the app is on screen it ignores pushes on purpose, so press Home before a test. Use a build with `google-services.json` (one file from the Firebase console covers all three apps; not in Git). The first Captain build with it was made on 2026-12-26. Builds before that never get a push.
2. Some phones stop background services to save battery. See on real phones whether the app has to ask to be left alone. Xiaomi switches "Autostart" off for a new app, which may stop requests while it is closed.
3. Try a whole delivery on an Android phone with the real backend. Food and Grocery delivery, the Rides | Delivery switch and the new top bar were tried only in the browser preview with made-up answers, and the Android sound module was not run on a phone.
4. The server has no rider balance for Food and Grocery yet: the app adds up the last 100 delivered orders of each and cannot take off cash already handed in.
5. On an Android phone, tilt the map with two fingers, and go offline and see that the driver stays offline with the app in front and behind.
6. See on an Android phone what the app says when location is switched off or only approximate. Going online was tried on a phone on 2026-12-26 and works.

## Blocked

- Sign-up photos are switched off (`canSendPhotos` in `src/SignUpScreen.tsx`) until `core/media` can store files. Our team checks the papers in person.
- The client has to confirm the document list in `src/modules/mobility/vehicles.ts`
- Login on the live server needs SMS keys. Until then only the number under Test phones in the developer panel can log in, because Default OTP is off ([core](core.md))

## Log

- 2026-12-28, shubhamjamliya: an approved captain is asked once, on the first start, which jobs they take (`FirstJobsScreen`). Not seen on a phone.
- 2026-12-28, shubhamjamliya: new page Profile > My services (`src/ServicesScreen.tsx`) with a switch for each job. Needs the backend with `PUT /driver/jobs`; typecheck only, not seen on a phone or in the browser.
- 2026-12-28, Ankit: the app now uses the new live address `infinitysuperapp.com`. The earlier one is off, so apps built before this cannot connect: install a new build.
- 2026-12-26, Aman: cash bike rides on a Xiaomi (Android 13) with the live server: request card, accept, wrong and right start code, way for two-wheelers, cash, balance. Fixed what they showed. A driver who left "Trip finished" or "Trip cancelled" open got no new requests, and did not see a ride accepted on the card; `useRides.ts` now keeps asking. The folded trip panel disappeared, or left the map small when opened; the open panel now has a measured height, as Android keeps an old flex basis. The keyboard covered the start code (`KeyboardRoom` in `parts.tsx`). A wrong code no longer shows a green tick, and each part of a trip starts at the top. Phones need a new build.
- 2026-12-26, Aman: requests can be made small and opened again, on Home and on every other page; closing one used to hide it for good. The panel of a running ride folds away for a large map. "Show the way" gives bikes the way for two-wheelers. Checked in the browser preview with made-up answers, not on a phone. A release build with the Firebase file was made, and a made-up request pushed from the server code showed its card and played its sound over the home screen of a Xiaomi (Android 13).
- 2026-12-26, Aman: a driver who goes offline stays offline. A position still on its way, from the app or from `LocationShareService`, switched them on again. Rides also show the driver's own vehicle from behind on the map, made by `design/driver/home.mjs`, and two fingers tilt the map. Offline and the markers were checked in the browser preview with made-up answers, and the race has tests. The tilt and the Android service were not tried on a phone. Phones need a new build.
- 2026-12-26, Aman: going online should no longer fail indoors with "Could not find your location". The app asked only GPS; now it also asks the network (`src/position.ts`). The message says whether location is off, not allowed, only approximate or not found, and "Phone settings" opens the page that helps. Going online works on a phone with the new release build; the other messages were not tried there. Phones need this new build. The Customer app's taxi screens and the Vendor app still ask only GPS.
- 2026-12-26, shubhamjamliya: the Rides / Delivery switch has a dark outline, around the switch and around the chosen side (`ModeSwitch.tsx`). Checked in the browser preview, not on a phone.
- 2026-12-25, Aman: `StreetMap` shows Google's own map, with the map of pictures as fallback (`src/googleMap.ts`), for rides and deliveries. A build needs `GOOGLE_MAPS_ANDROID_API_KEY` in `backend/.env`; without it only the fallback shows. Run `npm install` again: `react-native-maps` is new. See decision 0005.
- 2026-12-25, shubhamjamliya: new rides and deliveries also show as a card over other apps, sent by Firebase push, and an online driver's position keeps going while another app is in front (`src/requestCard.tsx`, `Request*.kt`, `LocationShareService.kt`). Needs `android/app/google-services.json` (not in Git) and the backend and migration deployed. The Android code compiles (checked when merged into `main`), but no APK was built and nothing was tried on a phone.
- 2026-12-25, Ankit: the app icon now shows the whole logo with its words, like the other two apps. `design/logo/icons.py` makes the icons of all three apps; this one is from `design/logo/infinity-captain-logo.png`.
- 2026-12-25, shubhamjamliya: no loader follows the splash. The profile of a logged in driver loads while the splash plays (`App.tsx`); it still shows if the server is slower than the splash. Checked in the browser preview, not on a phone.
- 2026-12-25, shubhamjamliya: the Delivery home follows a design the developer gave: new top bar, switches, tab bar, rider marker and order sheet. A notification bell replaced the safety button. New pictures come from `design/driver/home.mjs`. Checked in the browser preview with a made-up request, not on a phone.
- 2026-12-25, shubhamjamliya: Delivery draws its own bike, with a parcel box and "DELIVERY" on the tank (`parcel.webp`, made by `design/driver/parcel.mjs`), on the Home card, the map and the profile. Rides keep the captain's own vehicle. Checked in the browser preview, not on a phone.
- 2026-12-25, shubhamjamliya: one business that does not answer no longer breaks Delivery. Food and Grocery are asked separately (`fromEach` in `src/delivery/api.ts`) and the screen names the one that failed. The cause seen was Grocery without its migration, now applied; Delivery was then checked in the browser preview against the real backend.
- 2026-12-25, shubhamjamliya: the map draws Google's pictures when a key is saved, else OpenStreetMap as before. Tried in the browser preview with made-up answers from Google, not with a real key or on a phone. The Customer app's map is unchanged.
- 2026-12-25, shubhamjamliya: a top bar with the duty switch and Rides | Delivery, a full map Home with a slim info card, and plain fonts and weights in the whole app. The slide switch and the bottom panel of Home are gone. Tried in the browser preview with made-up answers.
- 2026-12-25, shubhamjamliya: added Food and Grocery delivery (`src/delivery`) and the order sound. Not tried on a phone or with the real backend.
- 2026-12-25, shubhamjamliya: the browser preview reaches a server again. It called the live address directly, which a browser refuses; now it goes through the preview's proxy, to the backend on this PC or `API_TARGET` (`web/vite.config.mjs`). Phone builds are unchanged.
- 2026-12-25, shubhamjamliya: the app is now called Infinity Captain: the name on the phone, the splash (word redrawn in `splash.webp` and `splash-still.png`, logo `design/logo/infinity-captain-logo.png`) and the messages. Python was not on this PC, so `splash.py` was updated but not run. Not built on a phone.
- 2026-12-25, shubhamjamliya: sending or checking a code stays one request however fast it is tapped. After a failed send the button waits (30 seconds, 5 when nothing answered), sending gives up after 20 seconds, and "a code was just asked for" opens the code step. Tried in the browser preview with made-up answers.
- 2026-12-25, Aman: added the missing parts of the existing driver app, in Ankit's new look. `StreetMap` takes a `road`, and `Sheet` scrolls when it is long. Tried in the browser preview with made-up answers.

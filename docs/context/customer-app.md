# Customer app

**Status:** In progress

## Done

- Splash with sound
- Login by phone code, connected to the backend
- Home, profile and offline screens, and pages for services, history, wallet, notifications, about, terms and privacy
- The city is found at the start. The customer can pick a place on a map or by search and save addresses (`src/LocationScreen.tsx`, `src/AddAddressScreen.tsx`)
- Edit profile with a photo from the camera or gallery, email, date of birth and gender
- 12 themes in the colours of the home cards. A style that uses colours goes in `themed(() => ({ ... }))` of `src/ui.tsx`, or it stays teal
- 249 languages, in the app itself, so a change is instant and needs no internet
- Search of services on the home screen, and voice search on Android
- The logged-in user is remembered on the phone
- The Food and Grocery cards open their modules, and the Mobility card opens rides, parcels and rental ([M01](modules/M01-mobility.md))

## In progress

- The rebuilt Mobility screens ([M01](modules/M01-mobility.md)) need the backend of the same version. Payment was not tried on a phone. It cannot be tried in the browser preview.

## Next

- Open each other module from its home card when the module is built: add it to `built` in `App.tsx`
- Use one address book. The location page keeps its addresses with the user, Food and Grocery use `src/kit/addressBook.ts` and Mobility its own list
- Give `src/kit` and the Food and Grocery modules the languages. They are in English. Food is red and Grocery is green, whatever theme is picked. Mobility follows the theme; its new texts wait for `npm run translate`
- Have the translations read by speakers. Only Hindi was read and corrected

## Blocked

- Photo, email, birth date, gender, addresses, theme and language are only on the phone, and logging out deletes them, until the backend stores them
- Wallet, bookings and notifications show no real data until their backend exists
- Login on the live server needs SMS keys. Test phones from the developer panel can log in without them after the next deployment ([core](core.md))
- The free map pictures are only for testing and light use. A busy app needs a paid provider ([decision 0005](../decisions/0005-maps-and-places.md)).

## Log

- 2026-12-25, Aman: Google's own map on the address page (`src/AddressMap.tsx`) and the ride pages, with the free map as fallback (`src/googleMap.ts`). A build needs `GOOGLE_MAPS_ANDROID_API_KEY` in `backend/.env`; without it only the free map shows. Run `npm install` again: `react-native-maps` is new. See decision 0005.
- 2026-12-25, Ankit: the app icon now shows the whole logo with its words, like the other two apps. `design/logo/icons.py` makes the icons of all three apps; this one is from `design/logo/infinity-logo.png`.
- 2026-12-25, Ankit: new top of the login page. The logo of the splash glides to its place there while the white melts away, so `LoginScreen` is now mounted under the splash (`handoff` in `App.tsx`). Without the splash, for example after logging out, the infinity sign forms from a flowing ribbon (`design/login`). The About page still shows the old "I" logo.
- 2026-12-25, Aman: the browser preview now draws MapLibre maps with lines, circles and markers (`web/maplibre.jsx`, `web/tiles.js`), so map pages can be tried on a PC.
- 2026-12-24, shubhamjamliya: the browser preview now uses the live API, like the app itself, so orders and changes made in it are real. To use the backend on your PC, set `API_TARGET=http://localhost:5000` before `npm run web`.
- 2026-12-24, Ankit: the newest test APK, with Mobility, is built from the tag `customer-test-apk-6`. It has no real login, so pages that need an account, such as booking a ride or ordering, do not work in it. Never merge that tag.
- 2026-12-24, Ankit: all work is on `main` and the other branches are deleted. The code of the test APKs is kept as the tag `archive/customer-test-login`, and the older phone login as `archive/customer-login`. Never merge either.
- 2026-12-24, Ankit: opening Services or History from the profile now also closes the module below it, when the profile was opened from Food or Grocery.
- 2026-12-24, Aman: added the Mobility module. New native package `react-native-razorpay`: run `npm install` and rebuild.
- 2026-12-24, ajaypanchal761: added the location pages, wallet, services, history, notifications, edit profile, themes and languages, and joined them with the phone login and the Food module. The main colour of the app is teal, so Food is teal too (`color.purple` is now the colour of the theme). New native packages: run `npm install` and rebuild.
- 2026-12-24, ajaypanchal761: after changing texts run `npm run translate`. It translates only new texts on the PC and keeps corrections made by hand in `src/languages`. In screens use `Text` or `Label` of `src/ui.tsx`, and `t()` for placeholders, alerts and texts with changing parts.
- 2026-12-24, shubhamjamliya: `useLoad` takes a key as third argument; data loaded under a key is remembered while the app runs, so a module that is opened again shows at once and refreshes quietly. `makeLook` also gives `TabBar`, the floating bar at the bottom of a module. `FoodModule` and `GroceryModule` take `onProfile`, which the bar's Profile button calls.
- 2026-12-24, shubhamjamliya: `makeLook` in `src/kit/look.tsx` now also gives `Banners`, a strip of pictures that slides by itself.
- 2026-12-24, shubhamjamliya: photos kept on our server are stored as a path. Show them through `Photo` in `src/kit`, or `photoUrl` in `src/api.ts`, which put the API address in front. The same was done in the Vendor app and the admin panel.
- 2026-12-24, shubhamjamliya: added `src/kit/look.tsx`. A module that wants colours of its own calls `makeLook` once with its palette and gets its buttons, chips, headers, sheets and cart bar in those colours. Food (red) and Grocery (green) use it; this departs from the "no new colours" rule and was asked for by the developer.
- 2026-12-24, shubhamjamliya: the press feedback (`Press`) and loading blocks (`Skeleton`) moved from the Food module to `src/kit/parts.tsx`, so every module can use them.
- 2026-12-24, shubhamjamliya: the address book, icons, page stack and common parts moved from the Food module to `src/kit`, so other modules can use them. Food keeps its own look in `src/modules/food/parts.tsx`.
- 2026-12-24, shubhamjamliya: added a browser preview (`npm run web`, port 5174). It is for trying screens on a PC, not for release. New dev packages: run `npm install`.
- 2026-12-24, shubhamjamliya: login now uses the backend and Food ordering works. New native packages: run `npm install` and rebuild.
- 2026-12-24, Ankit: test APKs come from `test/customer-login-dev`, which accepts a fixed test code. Never merge that branch.
- 2026-12-23, Ankit: created this file from the state of the code.

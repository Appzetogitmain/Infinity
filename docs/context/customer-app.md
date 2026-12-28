# Customer app

**Status:** In progress

## Done

- Splash with sound
- Login by phone code, connected to the backend
- Home, profile and offline screens, and pages for services, history, wallet, notifications, about, terms and privacy
- The street the phone is in is found at each start and shown on the home page. Food and Grocery deliver there until the customer picks another address. Mobility finds its pickup itself. The customer can also pick a place on a map or by search and save addresses (`src/LocationScreen.tsx`, `src/AddAddressScreen.tsx`)
- Place search and addresses come from Google through our server, and from the phone when the server has no answer (`src/PlaceSearch.tsx`). The new address of Food and Grocery can be searched, and fills in street, city and pincode. Tried in the browser preview, not on a phone yet
- Edit profile with a photo from the camera or gallery, email, date of birth and gender
- 12 themes in the colours of the home cards. A style that uses colours goes in `themed(() => ({ ... }))` of `src/ui.tsx`, or it stays teal
- 249 languages, in the app itself, so a change is instant and needs no internet
- Search of services on the home screen, and voice search on Android
- The logged-in user is remembered on the phone
- The Food and Grocery cards open their modules, and the Mobility card opens rides, parcels and rental ([M01](modules/M01-mobility.md))
- The Beauty card opens salons and booking ([M11](modules/M11-beauty.md)). Tried only in the browser preview with stand-in answers.
- The Pet Care card opens vets, clinics, groomers and dog walks ([M08](modules/M08-pet-care.md))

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

- 2026-12-28, pet care developer: Pet Care can now book visits and dog walks, with a live map. Seen in the browser preview with a stand-in for the database, not on a phone.
- 2026-12-26, pet care developer: the Pet Care card opens its module (`built` in `App.tsx`). It needs the tables of `20261229090000_pet_care`. Seen in the browser preview, not on a phone.
- 2026-12-28, rituRajsinghchouhan: Beauty has bridal, visits at home, packages, products, courses and laser. It needs a backend with the third Beauty migration. Tried only in the browser with stand-in answers.
- 2026-12-26, rituRajsinghchouhan: the Beauty card opens the new Beauty module. It needs a backend with `/beauty` and its migration.
- 2026-12-26, ratneshranve: `FitnessModule` now takes `onLocation` and `onNotifications`, which open those pages of the app above it. Its colours are teal and lime. No new package.
- 2026-12-26, ratneshranve: the Fitness card opens the new Fitness module, in the violet of its card, on `feature/M07-fitness`. No new package. Until the backend has its tables the pages show an error. On Node older than 22.18 `npm test` cannot read the `.ts` files: use `node --experimental-strip-types --test`.
- 2026-12-26, Ankit: a release build now clears the copied pictures first (`android/app/build.gradle`). App Builder keeps the build folder, so `banner-kitchen` from Grocery was there as .jpg and .webp, and the build failed. The Vendor and Driver apps do not have this yet.
- 2026-12-26, ajaypanchal761: the Warehousing card shows a warehouse with a forklift and the badge "Warehousing". Before, it had a stethoscope and "Wellness". The picture has no words in it, because the card writes them.
- 2026-12-26, ajaypanchal761: "Select a location" shows the last place of the phone and what is around it at once (`location:1` in the storage, filled by `keepAround` when the app starts) and checks the place meanwhile. A tap on "Use current location" during that check waits for its answer. The Razorpay helper of Mobility is now `src/kit/pay.ts`, for all modules; `modules/mobility/pay.ts` passes it on.
- 2026-12-26, ajaypanchal761: Grocery has a font of its own, Figtree, added in `MainApplication.kt`, `Info.plist` and `web/index.html`: rebuild the app. iOS was not built. A module sets its font with `Letters` of `src/ui.tsx`; without it nothing changes. `GroceryModule` no longer takes `onProfile`; it takes `onLocation` (opens the location page of the app) and `covered` (true while a page of the app is above it). `App.tsx` calls `warmGrocery` once the home page has settled, because the code of a module loads only when it is first used. The home page and Grocery show an address only up to the building (`upToBuilding` in `src/places.ts`). `Stack` of `src/kit/pages.tsx`, also used by Food, listens to the back button once, so a page of the app opened above a module gets it first.
- 2026-12-25, ajaypanchal761: the app looks for the exact street at the start (`LocateScreen`), not only the city. `useAddressBook(user.place)` gives Food and Grocery that place as their address, with `here` as the first row of "Your addresses"; a saved address within 60 m goes before it, and an address picked in a module counts until the place on the home page changes. A module that delivers should pass `user.place` too. `LocationModule.kt` now asks for the exact place: rebuild the app.
- 2026-12-25, ajaypanchal761: `makeLook`: `TabBar` takes `isFull` (fills the bottom of the screen, no pill behind the open one), and a `Banner` whose words are in its picture has a `label` instead of a `title`; `Banners` takes `round`, the radius of its corners. `useLoad`, also used by Grocery: when something else is asked for and that fails, the old list no longer stays as if it were the answer; the page shows the error.
- 2026-12-25, Aman: Google's own map on the address page (`src/AddressMap.tsx`) and the ride pages, with the free map as fallback (`src/googleMap.ts`). A build needs `GOOGLE_MAPS_ANDROID_API_KEY` in `backend/.env`; without it only the free map shows. Run `npm install` again: `react-native-maps` is new. See decision 0005.
- 2026-12-25, Ankit: the app icon now shows the whole logo with its words, like the other two apps. `design/logo/icons.py` makes the icons of all three apps; this one is from `design/logo/infinity-logo.png`.
- 2026-12-25, Ankit: new top of the login page. The logo of the splash glides to its place there while the white melts away, so `LoginScreen` is now mounted under the splash (`handoff` in `App.tsx`). Without the splash, for example after logging out, the infinity sign forms from a flowing ribbon (`design/login`). The About page still shows the old "I" logo.
- 2026-12-25, Aman: the browser preview now draws MapLibre maps with lines, circles and markers (`web/maplibre.jsx`, `web/tiles.js`), so map pages can be tried on a PC.
- 2026-12-24, shubhamjamliya: the browser preview now uses the live API, like the app itself, so orders and changes made in it are real. To use the backend on your PC, set `API_TARGET=http://localhost:5000` before `npm run web`.
- 2026-12-24, ajaypanchal761: the location pages and the address form of Food and Grocery use Google through our server. For an address or a search use `lineAt` and `PlaceResults` of `src/PlaceSearch.tsx`. The list of nearby places and the map pictures stay on the free OpenStreetMap data, so no key is in the app.
- 2026-12-24, ajaypanchal761: `Banners` of `makeLook` takes `dots` (false hides the dots) and `ratio` (its height for a width of 1). Without them it is as before, so Grocery did not change.
- 2026-12-24, ajaypanchal761: tried the app on a phone with the development database: the local address in `src/api.ts`, `npm run dev` in `backend`, Metro, and `adb reverse` for ports 5000 and 8081. Only a debug build works this way, because a release build blocks `http`. Never commit the local address.
- 2026-12-24, Ankit: the newest test APK, with Mobility, is built from the tag `customer-test-apk-6`. It has no real login, so pages that need an account, such as booking a ride or ordering, do not work in it. Never merge that tag.
- 2026-12-24, Ankit: all work is on `main` and the other branches are deleted. The code of the test APKs is kept as the tag `archive/customer-test-login`, and the older phone login as `archive/customer-login`. Never merge either.
- 2026-12-24, Ankit: opening Services or History from the profile now also closes the module below it, when the profile was opened from Food or Grocery.
- 2026-12-24, Aman: added the Mobility module. New native package `react-native-razorpay`: run `npm install` and rebuild.
- 2026-12-24, ajaypanchal761: added the location pages, wallet, services, history, notifications, edit profile, themes and languages, and joined them with the phone login and the Food module. The main colour of the app is teal, so Food is teal too (`color.purple` is now the colour of the theme). New native packages: run `npm install` and rebuild.

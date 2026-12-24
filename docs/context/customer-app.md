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
- The Food card opens the Food module, and the Mobility card opens rides, parcels and rental ([M01](modules/M01-mobility.md))

## In progress

- The Mobility module is on `feature/M01-taxi`, together with the new layout from `main`, and is not merged into `main` yet. The debug Android build with the payment package works, but payment was not tried on a phone. It cannot be tried in the browser preview.

## Next

- Open each other module from its home card when the module is built: add it to `built` in `App.tsx`
- Use one address book. The location page keeps its addresses with the user, Food uses `src/kit/addressBook.ts` and Mobility its own list
- Give `src/kit` and the Food and Mobility modules the themes and languages. They are in English and take the teal of the default theme
- Have the translations read by speakers. Only Hindi was read and corrected

## Blocked

- Photo, email, birth date, gender, addresses, theme and language are only on the phone, and logging out deletes them, until the backend stores them
- Wallet, bookings and notifications show no real data until their backend exists
- Login on the live server needs a deployment and SMS keys
- The free map pictures are only for testing and light use. A busy app needs a paid provider ([decision 0005](../decisions/0005-maps-and-places.md)).

## Log

- 2026-12-24, Aman: added the Mobility module. New native package `react-native-razorpay`: run `npm install` and rebuild.
- 2026-12-24, ajaypanchal761: added the location pages, wallet, services, history, notifications, edit profile, themes and languages, and joined them with the phone login and the Food module. The main colour of the app is teal, so Food is teal too (`color.purple` is now the colour of the theme). New native packages: run `npm install` and rebuild.
- 2026-12-24, ajaypanchal761: after changing texts run `npm run translate`. It translates only new texts on the PC and keeps corrections made by hand in `src/languages`. In screens use `Text` or `Label` of `src/ui.tsx`, and `t()` for placeholders, alerts and texts with changing parts.
- 2026-12-24, shubhamjamliya: the address book, icons, page stack and common parts moved from the Food module to `src/kit`, so other modules can use them. Food keeps its own look in `src/modules/food/parts.tsx`.
- 2026-12-24, shubhamjamliya: added a browser preview (`npm run web`, port 5174). It is for trying screens on a PC, not for release. New dev packages: run `npm install`.
- 2026-12-24, shubhamjamliya: login now uses the backend and Food ordering works. New native packages: run `npm install` and rebuild.
- 2026-12-24, Ankit: test APKs come from `test/customer-login-dev`, which accepts a fixed test code. Never merge that branch.
- 2026-12-23, Ankit: created this file from the state of the code.

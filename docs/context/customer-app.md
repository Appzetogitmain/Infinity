# Customer app

**Status:** In progress

## Done

- Splash with sound
- Login by phone code, connected to the backend
- Home, profile and offline screens
- Search of services on the home screen, and voice search on Android
- The logged-in user is remembered on the phone
- The Food card opens the Food module, and the Mobility card opens rides, parcels and rental ([M01](modules/M01-mobility.md))

## In progress

- The Mobility module is on `feature/M01-taxi` and not merged. The debug Android build with the payment package works, but payment was not tried on a phone. It cannot be tried in the browser preview.

## Next

- Open each other module from its home card when the module is built

## Blocked

- City and profile photo are samples until location and photo upload exist
- Login on the live server needs a deployment and SMS keys
- The free map pictures are only for testing and light use. A busy app needs a paid provider ([decision 0005](../decisions/0005-maps-and-places.md)).

## Log

- 2026-12-24, Aman: added the Mobility module. New native package `react-native-razorpay`: run `npm install` and rebuild.
- 2026-12-24, shubhamjamliya: added a browser preview (`npm run web`, port 5174). It is for trying screens on a PC, not for release. New dev packages: run `npm install`.
- 2026-12-24, shubhamjamliya: login now uses the backend and Food ordering works. New native packages: run `npm install` and rebuild.
- 2026-12-24, Ankit: test APKs come from `test/customer-login-dev`, which accepts a fixed test code. Never merge that branch.
- 2026-12-23, Ankit: created this file from the state of the code.

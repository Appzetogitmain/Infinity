# Customer app

**Status:** In progress

## Done

- Splash with sound
- Login by phone code, connected to the backend
- Home, profile and offline screens
- Search of services on the home screen, and voice search on Android
- The logged-in user is remembered on the phone
- The Food card opens the Food module

## In progress

- Nothing

## Next

- Open each other module from its home card when the module is built

## Blocked

- City and profile photo are samples until location and photo upload exist
- Login on the live server needs a deployment and SMS keys

## Log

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

# Vendor app

**Status:** In progress

## Done

- One app for every kind of vendor. The first screen asks: restaurant, store or seller, or service provider.
- Login by phone code
- Restaurant (`src/modules/food`): register, approval status, orders, menu and add-ons, open or closed, breaks and opening hours
- The look and layout of the team's existing partner app: teal bars, tabs for Home, Inventory, Orders, Outlets and Explore. Its colours and parts are in `src/theme.ts` and `src/ui.tsx`, not `shared/`.
- A browser preview for trying it on a PC: `npm run web`, port 5175

## In progress

- Nothing

## Next

- Store or seller, with the Grocery module
- Service provider, with the Home Services module

## Blocked

- The photos in `src/assets` came from the team's existing partner app. Their source and licence are not recorded.
- No notifications, so the app must be open to see a new order
- No photo upload. A dish photo is added as a link.

## Log

- 2026-12-24, shubhamjamliya: redesigned the app. New native packages `react-native-svg` and `lucide-react-native`: run `npm install` and rebuild.
- 2026-12-24, shubhamjamliya: added login, the business type screen and the restaurant side. New native packages: run `npm install` and rebuild.
- 2026-12-23, Ankit: created this file from the state of the code.

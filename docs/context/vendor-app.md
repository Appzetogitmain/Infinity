# Vendor app

**Status:** In progress

## Done

- One app for every kind of vendor. The first screen asks: restaurant, store or seller, or service provider.
- Login by phone code
- Restaurant (`src/modules/food`): register, approval status, a home page with today's sales, orders with history, an alert for each new order, menu and add-ons, open or closed, breaks and opening hours
- Store or seller (`src/modules/grocery`): register a store, approval status, orders, products and store page. "Become a seller" opens; the pages of an approved store are not yet tried on a screen.
- The look and layout of the team's existing partner app: teal bars, tabs for Home, Inventory, Orders, Outlets and Explore. Its colours and parts are in `src/theme.ts` and `src/ui.tsx`, not `shared/`.
- A browser preview for trying it on a PC: `npm run web`, port 5175

## In progress

- Nothing

## Next

- The restaurant pages Analytics, Offers, Reports and Reviews. Home links to them, but they only say that they are not ready.
- Review `src/modules/food/index.tsx` (Dev 3): it was rewritten during the merge to join the new pages
- Service provider, with the Home Services module

## Blocked

- The photos in `src/assets` came from the team's existing partner app. Their source and licence are not recorded.
- No notifications, so the app must be open to see a new order
- No photo upload. A dish photo is added as a link.

## Log

- 2026-12-24, Ankit: merged shubhamjamliya's unfinished branch `wip/vendor-app-partner`: the new restaurant pages and the grocery seller side. Wrote the part that joins the restaurant pages, and connected the seller side. Login, restaurant orders and "Become a seller" were tried in the browser preview, not on a phone.
- 2026-12-24, shubhamjamliya: redesigned the app. New native packages `react-native-svg` and `lucide-react-native`: run `npm install` and rebuild.
- 2026-12-24, shubhamjamliya: added login, the business type screen and the restaurant side. New native packages: run `npm install` and rebuild.
- 2026-12-23, Ankit: created this file from the state of the code.

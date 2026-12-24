# Vendor app

**Status:** In progress

## Done

- One app for every kind of vendor. The first screen asks: restaurant, store or seller, or service provider. Restaurant and seller can be chosen, and the choice is kept on the phone until logout. Service provider says "Coming soon".
- Login (`src/auth`): the kind of partner, the phone number, then the code from the SMS. The kind is kept on the phone until logout.
- A business module is plugged in in `src/partners.tsx`. Each one gets the logged-in user and `onLogout`, and shows the login and "Log out" itself.
- Restaurant (`src/modules/food`): register, the wait for approval, then five tabs.
  - Home and Orders: orders are read every 5 seconds while the app is open. A new order shows over every page with Accept and View, and the phone vibrates until it is answered.
  - Menu: dishes by category with photo, price, price before discount, sizes, add-ons and veg mark, search and filters, a stock switch that works at once, approval badges, and forms for dishes, categories and add-ons.
  - Insights: orders and sales by day, best-selling dishes, busiest hours and rates, counted on the phone from the orders of the last 30 days (500 at most).
  - More: restaurant info (accepting orders, breaks, opening hours for each day, closed days, cooking time, delivery distance), reviews, the coupons customers can use, earnings, documents, help and support, payout requests, monthly invoices and tax summary, outlets (add and switch), storefront, rules and policies, log out.
- Seller (`src/modules/grocery`): the Grocery module. Its state is in [modules/M03-grocery.md](modules/M03-grocery.md).
- The look of the team's existing partner app: teal bars and a floating tab bar. Its colours and parts are in `src/theme.ts` and `src/ui.tsx`, not `shared/`.
- A browser preview for trying it on a PC: `npm run web`, port 5175
- `npm test` runs every `src/**/*.test.mjs`: the model tests of Food and Grocery.

## In progress

- Nothing

## Next

- Decide who pays for a coupon that a restaurant makes itself. Today the platform pays for every coupon. The page (`src/modules/food/offers/Coupons.tsx`) and its API (`partnerOfferRoutes`) are written, but not switched on.
- Let a partner read the terms and the privacy policy from the login: the tick box is there, the texts cannot be opened yet.
- Service provider, with the Home Services module

## Blocked

- The photos in `src/assets` came from the team's existing partner app. Their source and licence are not recorded.
- No notifications and no alert sound: the app must be open to see a new order, and it only vibrates.
- No photo upload. The photo of a dish, a category or the restaurant's cover is added as a link.
- These lines of the restaurant's More list say "Coming soon" because the API has nothing for them: combos, menu upload from a sheet, replies to reviews, complaints and refunds, refer and earn. "Your own offers and coupons" says it until the question under Next is answered.
- Login and every page were opened in the browser preview against the development API, for a restaurant and for a store. No order was taken through the app, and it was not tried on a phone.
- A restaurant's approved details (name, address, licences) cannot be changed in the app: the API refuses it after approval.

## Log

- 2026-12-24, shubhamjamliya: the browser preview now uses the live API, like the app itself, so orders and changes made in it are real. To use the backend on your PC, set `API_TARGET=http://localhost:5000` before `npm run web`.
- 2026-12-24, shubhamjamliya: new login flow in `src/auth` in place of `LoginScreen` and `PartnerTypeScreen`, and all restaurant and seller pages are now opened from the More lists.
- 2026-12-24, shubhamjamliya: rebuilt the restaurant side around live orders (tabs Home, Orders, Menu, Insights, More) and plugged the Grocery module in as the seller. A module now takes `user` and `onLogout` (`PartnerModuleProps` in `src/partners.tsx`), not `phone` and `account`.
- 2026-12-24, Ankit: merged shubhamjamliya's unfinished branch `wip/vendor-app-partner`: the new restaurant pages and the grocery seller side. Wrote the part that joins the restaurant pages, and connected the seller side. Login, restaurant orders and "Become a seller" were tried in the browser preview, not on a phone.
- 2026-12-24, shubhamjamliya: redesigned the app. New native packages `react-native-svg` and `lucide-react-native`: run `npm install` and rebuild.
- 2026-12-24, shubhamjamliya: added login, the business type screen and the restaurant side. New native packages: run `npm install` and rebuild.
- 2026-12-23, Ankit: created this file from the state of the code.

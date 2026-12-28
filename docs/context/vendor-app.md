# Vendor app

**Status:** In progress

## Done

- One app for every kind of vendor and one login: the phone number, then the code from the SMS (`src/auth`). No business is chosen there.
- Sign-up (`src/signup`), after the login, on white pages with plain fields, no cards and no colour behind the title: 1. the partner's name, email and address; 2. the services, one or more of 11 (all modules except Mobility); 3. business name and offers for each service, then all the documents: those asked of everyone (PAN, masked Aadhaar, photo, bank proof, address proof) and those of the chosen services, such as the FSSAI licence for Food. One tap sends everything for approval. A paper two services need is sent once.
- "My services" shows each one as under review, approved, or sent back with the reason. An approved Food or Grocery opens its module; the other nine say they open soon. A partner with one open business goes straight into it, and reaches the list from its More page. Someone whose restaurant or store already ran is not asked to sign up again.
- The restaurant and store forms are filled from the sign-up.
- A business module is plugged in in `src/partners.tsx`. Each one gets the logged-in user, `onLogout`, `onServices` and `prefill`.
- Restaurant (`src/modules/food`): register, the wait for approval, then five tabs.
  - The top bar of Home has a wallet with what is still to be paid to the restaurant (it replaced the rating, which stays further down). It opens Withdraw.
  - Home and Orders: orders are read every 5 seconds while the app is open. A new order shows over every page with Accept and View, and the phone rings and vibrates until it is answered (switched off under More).
  - Menu: dishes by category with photo, price, price before discount, sizes, add-ons and veg mark, search and filters, a stock switch that works at once, approval badges, and forms for dishes, categories and add-ons.
  - Insights: orders and sales by day, best-selling dishes, busiest hours and rates, counted on the phone from the orders of the last 30 days (500 at most).
  - More: restaurant info (accepting orders, breaks, opening hours for each day, closed days, cooking time, delivery distance), reviews, the coupons customers can use, earnings, documents, help and support, payout requests, monthly invoices and tax summary, outlets (add and switch), storefront, rules and policies, log out.
- Seller (`src/modules/grocery`): the Grocery module. Its state is in [modules/M03-grocery.md](modules/M03-grocery.md).
- The look of the team's existing partner app: teal bars and a floating tab bar. Its colours and parts are in `src/theme.ts` and `src/ui.tsx`, not `shared/`.
- New order sound, for restaurant and grocery: `src/useRing.ts` plays the sound chosen in the developer panel (`GET /sounds/order`, asked every minute) in a loop with vibration, until the order is answered, opened or the alert is closed. Without an answer it plays the sound in the app. Android: the `OrderSound` module (`OrderSoundPackage.kt`), which follows the ringer mode and keeps the downloaded sound; the browser preview does it in `web/react-native.js`. The grocery alert now shows over every page and no longer stops after a minute.
- Delivery partner (`src/Rider.tsx`, `src/riderModel.ts`): an accepted order that nobody took has "Resend to delivery partner" on its card and page, with a 30 second countdown. Once one takes it, their name, vehicle number and a call button show instead. A grocery store can still deliver an order itself while no partner has it.
- Splash (`src/Splash.tsx`): the infinity road lights up with 💸 flying round it once and into the wallet of the top bar (`src/FlyingMoney.tsx`, `src/walletSpot.ts`), then "infinity VENDOR" and "Run your business, Get new orders, Earn more", with a sound on Android (`SplashSound` module). The first page loads behind it, so no spinner follows. Artwork and sound: `design/vendor/splash.mjs`.
- A browser preview for trying it on a PC: `npm run web`, port 5175
- `npm test` runs every `src/**/*.test.mjs`: the model tests of the sign-up, Food and Grocery.

- Home of the restaurant and the grocery store is a dashboard (`src/dashboard.tsx`): a small card with a big Online/Offline button, today's sales with yesterday to compare, four figures that count up, and a graph of sales, earnings or orders for 7 or 30 days.

## In progress

- Nothing

## Next

- Decide who pays for a coupon that a restaurant makes itself. Today the platform pays for every coupon. The page (`src/modules/food/offers/Coupons.tsx`) and its API (`partnerOfferRoutes`) are written, but not switched on.
- Let a partner read the terms and the privacy policy from the login: the tick box is there, the texts cannot be opened yet.
- Build the other nine businesses. A finished module is listed in `src/partners.tsx` and then replaces the registration form.

## Blocked

- **The sign-up needs a deploy before an app build uses it.** The app calls the live API, which does not have `/partner/signup` yet: a new partner would see an error until the backend is deployed. The photo picker is a new native library, so the app must also be rebuilt.
- The sign-up was tried in the browser preview with stand-in answers. Camera and gallery were not tried on a phone. On a phone only photos can be sent, not PDFs.
- **Phone login does not work against the live server** (checked 2026-12-25): sending a code answers `SMS_UNAVAILABLE`, because no SMS India Hub keys are saved. Default OTP is off by Ankit's decision (see [deployment.md](deployment.md)), so until the keys are saved only the number under Test phones in the developer panel can log in. The Customer and Driver apps use the same login.
- The photos in `src/assets` came from the team's existing partner app. Their source and licence are not recorded.
- No notifications: the app must be open to see a new order and ring for it. iPhone has no order sound yet, only vibration.
- The order sound and Resend were tried in the browser preview with stand-in answers, and the Android code compiles. Not heard on a phone, and not tried with the real server. Both need the backend with `/sounds/order` and the resend routes deployed.
- No photo upload. The photo of a dish, a category or the restaurant's cover is added as a link.
- These lines of the restaurant's More list say "Coming soon" because the API has nothing for them: combos, menu upload from a sheet, replies to reviews, complaints and refunds, refer and earn. "Your own offers and coupons" says it until the question under Next is answered.
- Login and every page were opened in the browser preview against the development API, for a restaurant and for a store. No order was taken through the app, and it was not tried on a phone.
- A restaurant's approved details (name, address, licences) cannot be changed in the app: the API refuses it after approval.

## Log

- 2026-12-26, shubhamjamliya: one login for every partner, then the sign-up with documents and "My services" (`src/signup`), in place of the business buttons before login and the support-request form (`src/apply`, removed). New native library `react-native-image-picker`: run `npm install` and rebuild.
- 2026-12-26, shubhamjamliya: a grocery seller now logs out from the More tab, with the same question as a restaurant; the login box left the Store tab.
- 2026-12-26, shubhamjamliya: the main colour is now orange with charcoal top bars, in place of blue (`src/theme.ts`, `RequestOverlay.kt`). Checked in the browser preview, not on a phone.
- 2026-12-25, shubhamjamliya: redesigned the home page of the restaurant and the grocery store as a dashboard with counting numbers and a graph. The graph replaced "What you earned". Numbers start from zero once the splash has gone, and pages scroll without a scroll bar. No new library. Seen in the browser preview with made-up orders, not with the real server or on a phone.
- 2026-12-25, shubhamjamliya: the app is a business blue in place of teal and green: navy bars, white pages, one blue (`src/theme.ts`; `colors.accent` for icons, links and switches), black splash and a blue new-order card. State and warning colours stay. Seen in the browser preview, not on a phone.
- 2026-12-25, shubhamjamliya: new orders also show as a card over other apps, with Accept, sent by Firebase push while the app is closed (`src/requestCard.tsx`, `Request*.kt`). Needs `android/app/google-services.json` (not in Git) and the backend and migration deployed. The Android code compiles (checked when merged into `main`), but no APK was built and nothing was tried on a phone.
- 2026-12-25, shubhamjamliya: added an animated splash with sound, removed the loader that followed it, and put a wallet in place of the rating on the restaurant's Home. New native module and library (`animated-webp`): rebuild the app. Seen in the browser preview, not on a phone.
- 2026-12-25, Ankit: new app icon: the logo with the words "infinity VENDOR". `design/logo/icons.py` makes the icons of all three apps; this one is from `design/logo/infinity-vendor-logo.png`, for Android, iOS and Play Store
- 2026-12-25, Ankit: the photo at the top of the login screens (`Hero` in `src/auth/ui.tsx`) and the green of the page headers (`Gradient` in `src/ui.tsx`) now fill the whole banner. On a phone it stopped before the right edge; the browser preview does not show this.
- 2026-12-25, shubhamjamliya: new orders ring with the sound set in the developer panel (new native module `OrderSound`: rebuild the app), and accepted orders without a delivery partner can be sent to them again.
- 2026-12-25, shubhamjamliya: sending a code now holds the button after a failure (30 seconds, 5 when nothing answered), goes to the code step when the server says one was just asked for, and gives up after 20 seconds. One tap stays one request.
- 2026-12-25, shubhamjamliya: buttons for all 11 businesses on the first screen, and a registration form for the nine without a module (`src/apply`). `PartnerType` now has the module id of each of them; `service` is gone. Tried in the browser preview with stand-in answers, not with the real server or on a phone.
- 2026-12-24, shubhamjamliya: the browser preview now uses the live API, like the app itself, so orders and changes made in it are real. To use the backend on your PC, set `API_TARGET=http://localhost:5000` before `npm run web`.
- 2026-12-24, shubhamjamliya: new login flow in `src/auth` in place of `LoginScreen` and `PartnerTypeScreen`, and all restaurant and seller pages are now opened from the More lists.
- 2026-12-24, shubhamjamliya: rebuilt the restaurant side around live orders (tabs Home, Orders, Menu, Insights, More) and plugged the Grocery module in as the seller. A module now takes `user` and `onLogout` (`PartnerModuleProps` in `src/partners.tsx`), not `phone` and `account`.
- 2026-12-24, Ankit: merged shubhamjamliya's unfinished branch `wip/vendor-app-partner`: the new restaurant pages and the grocery seller side. Wrote the part that joins the restaurant pages, and connected the seller side. Login, restaurant orders and "Become a seller" were tried in the browser preview, not on a phone.
- 2026-12-24, shubhamjamliya: redesigned the app. New native packages `react-native-svg` and `lucide-react-native`: run `npm install` and rebuild.
- 2026-12-24, shubhamjamliya: added login, the business type screen and the restaurant side. New native packages: run `npm install` and rebuild.
- 2026-12-23, Ankit: created this file from the state of the code.

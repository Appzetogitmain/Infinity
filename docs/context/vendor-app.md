# Vendor app

**Status:** In progress

## Done

- One app for every kind of vendor and one login: the phone number, then the code from the SMS (`src/auth`). No business is chosen there.
- Sign-up (`src/signup`), after the login, on white pages with plain fields, no cards and no colour behind the title: 1. the partner's name, email and address; 2. the services, one or more of 11 (all modules except Mobility); 3. business name and offers for each service, then all the documents: those asked of everyone (PAN, masked Aadhaar, photo, bank proof, address proof) and those of the chosen services, such as the FSSAI licence for Food. One tap sends everything for approval. A paper two services need is sent once.
- "My services" shows each one as under review, approved, or sent back with the reason. An approved Food or Grocery opens its module; Pet Care and Beauty open their modules too, which still register and approve the business themselves; Fitness opens already while it is under review, and one approval answers the papers and the gym; the other six say they open soon. A partner with one open business goes straight into it, and reaches the list from its More page. Someone whose business already ran is not asked to sign up again.
- The restaurant, store and Pet Care forms are filled from the sign-up.
- Beauty has no way back to "My services" yet: its module does not use `onServices`.
- A business module is plugged in in `src/partners.tsx`. Each one gets the logged-in user, `onLogout`, `onServices` and `prefill`.
- Restaurant (`src/modules/food`): register, the wait for approval, then five tabs: Home, Orders, Dining, Menu and Earnings. The More list opens from the profile button at the top right of every tab but Home.
  - The top bar of Home has the Online/Offline button. A break is started on Restaurant info. What is still to be paid to the restaurant is on the Earnings tab; Withdraw is under More.
  - Home and Orders: orders are read every 5 seconds while the app is open. A new order shows over every page with Accept and View, and the phone rings and vibrates until it is answered (switched off under More).
  - Dining (`src/modules/food/dining`): locked with a button "Request for dining" (`Locked.tsx`) until an admin approves; while the request waits, the page asks the server every 4 seconds and opens by itself. Then: table bookings under Today, Upcoming and History, with the details of the customer, cancel, the bill and "Paid at the restaurant". The button left of the title opens a sidebar with everything customers see about dining: the switch, timings, seats, photos, menu card, facilities and a text. Needs the backend with dining: it is not deployed yet.
  - Menu: dishes by category with photo, price, price before discount, sizes, add-ons and veg mark, search and filters, a stock switch that works at once, approval badges, and forms for dishes, categories and add-ons.
  - Earnings: earned, paid and due, day by day, and the payouts.
  - Insights (opened from More): orders and sales by day, best-selling dishes, busiest hours and rates, counted on the phone from the orders of the last 30 days (500 at most).
  - More: restaurant info (accepting orders, breaks, opening hours for each day, closed days, cooking time, delivery distance), reviews, the coupons customers can use, earnings, documents, help and support, payout requests, monthly invoices and tax summary, outlets (add and switch), storefront, rules and policies, log out.
- Seller (`src/modules/grocery`): the Grocery module. Its state is in [modules/M03-grocery.md](modules/M03-grocery.md).
- Salon (`src/modules/beauty`): the Beauty module. Its state is in [modules/M11-beauty.md](modules/M11-beauty.md).
- Pet Care (`src/modules/pet-care`): registration, then visits, walks, boarding, services, hours and earnings. Its state is in [modules/M08-pet-care.md](modules/M08-pet-care.md).
- The look of the team's existing partner app: light pages without a coloured top bar, and a charcoal tab bar along the bottom edge. Its colours and parts are in `src/theme.ts` and `src/ui.tsx`, not `shared/`.
- New order sound, for restaurant and grocery: `src/useRing.ts` plays the sound chosen in the developer panel (`GET /sounds/order`, asked every minute) in a loop with vibration, until the order is answered, opened or the alert is closed. Without an answer it plays the sound in the app. Android: the `OrderSound` module (`OrderSoundPackage.kt`), which follows the ringer mode and keeps the downloaded sound; the browser preview does it in `web/react-native.js`. The grocery alert now shows over every page and no longer stops after a minute.
- Delivery partner (`src/Rider.tsx`, `src/riderModel.ts`): an accepted order that nobody took has "Resend to delivery partner" on its card and page, with a 30 second countdown. Once one takes it, their name, vehicle number and a call button show instead. A grocery store can still deliver an order itself while no partner has it.
- Splash (`src/Splash.tsx`): the infinity road lights up with 💸 flying round it once and to the top right corner (`src/FlyingMoney.tsx`), then "infinity VENDOR" and "Run your business, Get new orders, Earn more", with a sound on Android (`SplashSound` module). The first page loads behind it, so no spinner follows. Artwork and sound: `design/vendor/splash.mjs`.
- A browser preview for trying it on a PC: `npm run web`, port 5175
- `npm test` runs every `src/**/*.test.mjs`: the model tests of the sign-up, Food, Grocery, Pet Care and Beauty.

- Home of the restaurant and the grocery store is a dashboard (`src/dashboard.tsx`): a small card with a big Online/Offline button, today's sales with yesterday to compare, four figures that count up, and a graph of sales, earnings or orders for 7 or 30 days.

## In progress

- Nothing

## Next

- Decide who pays for a coupon that a restaurant makes itself. Today the platform pays for every coupon. The page (`src/modules/food/offers/Coupons.tsx`) and its API (`partnerOfferRoutes`) are written, but not switched on.
- Let a partner read the terms and the privacy policy from the login: the tick box is there, the texts cannot be opened yet.
- Build the other seven businesses. A finished module is listed in `src/partners.tsx` and then replaces the registration form.
- Build the other eight businesses. A finished module is listed in `src/partners.tsx` and then replaces the registration form.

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

- 2026-12-29, for shubhamjamliya: the browser preview (`npm run web`) asks the live server. To try routes that are not deployed, start it with `API_TARGET=http://localhost:5000`.
- 2026-12-29, pet care testing: Pet Care uses the offers of the sign-up (`prefill.offers`) to choose the works. A new offer in `serviceOffers` needs its line in `worksOf`; a test fails without it.
- 2026-12-28, ratneshranve: Fitness opens while its sign-up is under review (`opensEarly` in `src/signup/model.ts`), so the partner waits once. "My services" shows papers that were sent back also for a business that is filled in already (`shownState`), and `prefill` has the ticked `offers`. Other services work as before.
- 2026-12-28, shubhamjamliya: Food orders paid from the wallet show "Paid from wallet".
- 2026-12-28, harsh: Home Service has credits and subscription, a training test, helpers, time away, messages and an emergency button. Compiled and tested in parts; not seen on a phone.
- 2026-12-28, harsh: the Home Service sign-up now opens a module (`src/modules/home-services`, in `partners.tsx`) once an admin approves it ([M04](modules/M04-home-services.md)). No new package. Seen in the browser preview with made-up answers, not with a real job.
- 2026-12-29, rituRajsinghchouhan: a module can give the parts of `src/ui.tsx` its own colours and title letters with `makeSkin` and `SkinProvider`. Only Beauty does; the others look as before. `Page` has `backdrop`. A photo that cannot be loaded shows its icon (`Thumb`).
- 2026-12-29, rituRajsinghchouhan: the Android card over other apps has "Slide to accept" and "Reject" for Beauty (`SlideToAccept.kt`, `RequestOverlay.kt`). "Reject" opens the app, which asks for the reason (`takeReject` in `src/requestCard.tsx`). A card with nothing to accept shows "View". The app needs a new build.
- 2026-12-28, rituRajsinghchouhan: Beauty orders show home deliveries: the address, the captain, "Ask again", and "I deliver it" when no captain takes it. Seen in the browser preview with made-up answers, not on a phone.
- 2026-12-28, rituRajsinghchouhan: new layout for the salon side of the Vendor app, in the same colours as the rest of the app. Home is a dashboard (switch for bookings, next customer, numbers of today, shortcuts), the calendar has a week strip, and services, team and shop are lists with a floating add button. Save stays at the bottom of every form. The shared parts are in `src/modules/beauty/look.tsx`. Seen in the browser preview, not on a phone.
- 2026-12-28, ajaypanchal761: restaurant, Dining: a paid bill says whether it was paid online, from the wallet or at the restaurant.
- 2026-12-28, ajaypanchal761: restaurant, Dining: "Make the bill" takes the name and the price of every dish, with a button to add more, and shows the sum, the GST of the admin and the total.
- 2026-12-28, ajaypanchal761: restaurant, Dining: no Accept and Decline any more, a table is booked at once. Tabs Today, Upcoming and History; the eye on a card shows who booked. An open booking of an earlier day is in History and can still be billed there. The open tab asks for new bookings every 5 seconds.
- 2026-12-28, ajaypanchal761: restaurant, Dining, Timings and seats: the form says from when to when customers can book, and warns when closing is set to 12:00 pm (noon) or opening to 12:00 am.
- 2026-12-28, pet care developer: Pet Care starts with a welcome page, asks in short steps, fills in what the sign-up knows, and leaves prices until after the approval. It has "My services" now.
- 2026-12-28, Ankit: `android/app/google-services.json` (Firebase project `infinity-817e0`) is in Git now, the same file in all three apps, so every build can get notifications. Builds before this cannot: install a new one. The private key of the server stays in the developer panel. Tried on an Oppo with Android 14 with test messages: the notification came in the background and closed, and left when cancelled. The card over other apps and real orders were not tried.
- 2026-12-28, rituRajsinghchouhan: Beauty owners choose photos from the gallery (`src/photo.ts`, `apiForm` in `src/api.ts`, new package `react-native-image-picker`). The app needs a new build. Tried in the browser, not on a phone.
- 2026-12-28, pet care developer: Pet Care partners have pages for the same nine features. `WalkTrackService.kt` now also follows a pet trip. Logging out warns when farm notes were not sent. Seen in the browser preview, not on a phone.
- 2026-12-28, ratneshranve: Fitness has an onboarding for 16 services, and tabs that follow from them. A phone that was invited as staff finds the invitation there, also without a business of its own. So `src/signup/load.ts` counts an invitation as a running business: staff send no papers. `Form.tsx` in Fitness makes a form from a list of fields; other modules could use it if it moves to a shared place.
- 2026-12-28, ratneshranve: new native module `Desk` (`DeskPackage.kt`): a QR scanner of Google and the phone's photo chooser, without new permissions. Only Fitness uses it (`src/modules/fitness/desk.ts`); other modules can. Rebuild the app. The Android code compiles; not tried on a phone.
- 2026-12-28, Ankit: the app now uses the new live address `infinitysuperapp.com`. The earlier one is off, so apps built before this cannot connect: install a new build.
- 2026-12-28, pet care developer: Pet Care has a tab for boarding and daycare, with spaces and a calendar. Seen in the browser preview with a stand-in for the database, not on a phone.
- 2026-12-28, pet care developer: new Android parts: `PhotoPickerModule.kt` (camera and gallery, usable by every module as `NativeModules.PhotoPicker`) and `WalkTrackService.kt` (sends the place during a dog walk, also with the screen off). Google Play asks for a declaration about the location service before the next release. A debug build works; not tried on a phone. iOS has neither.
- 2026-12-28, rituRajsinghchouhan: the salon side has home visits, advance, packages, products, courses, orders and the clinic licence. Tried only in the browser with stand-in answers.
- 2026-12-26, pet care developer: Pet Care has its own registration in place of the form of `src/apply`. Older applications stay in the admin panel, under Contact Messages of Pet Care. Seen in the browser preview, not on a phone.
- 2026-12-26, ratneshranve: Fitness, More has "Courts and trainers", on `feature/M07-fitness-release-2`.
- 2026-12-26, ratneshranve: "Fitness & Sports" opens the new module (`src/modules/fitness`) and no longer the registration form, on `feature/M07-fitness`. Do not release it before the backend has the Fitness tables. Fitness registrations that were already sent through the form have to be entered again by the partner.
- 2026-12-28, ajaypanchal761: restaurant, Dining: the times are chosen on the clock of the Android phone (new native package `@react-native-community/datetimepicker`: run `npm install` and rebuild); an iPhone and the browser show our own sheet (`TimeField.tsx`). Every `Sheet` in `src/ui.tsx` now stays above the navigation buttons of the phone. The cost for two and the photos of dishes are gone from the app; the column and the field `foodPhotos` stay in the API.
- 2026-12-28, ajaypanchal761: restaurant: new tab Dining, and photos can be chosen from the gallery of the phone. New native package `react-native-image-picker` (the version of the Driver app): run `npm install` and rebuild. `Page` in `src/ui.tsx` has `lead`, a place left of the title. The page for documents still takes files only in a browser.
- 2026-12-28, ajaypanchal761: restaurant: the tab More is gone from the bar. The same list opens from a round profile button at the top right of Orders, Menu and Earnings (`action` of `Page` and `RoundButton` in `src/ui.tsx`), with a back button. Home has no such button. The grocery store still has its tab More.
- 2026-12-26, ajaypanchal761: the cards on the home of the restaurant and the grocery store are all white with dark numbers and orange icons; `heroTone` and `statTones` are gone from `src/theme.ts`. The Online/Offline button has no shadow.
- 2026-12-26, ajaypanchal761: no page has a charcoal top bar any more: the title, back button and filters stand on the light page (`Page` in `src/ui.tsx`). `Choices` for the top of a page is now `inBar`, not `dark`. Only the login photo, the new order alert and the tab bar stay dark.
- 2026-12-26, ajaypanchal761: restaurant: the Online/Offline button took the place of the wallet in the top bar of Home, and the card "Accepting orders" with "Take a break" is gone (a break is still on Restaurant info). The tab Insights is now Earnings; Insights opens from More and from "Full report". The wallet chip is removed, so the money of the splash flies to the corner. The grocery store is unchanged.
- 2026-12-26, ajaypanchal761: the top of the restaurant's and the grocery store's home is dark text on a white page, without the charcoal background and the box with the first letter (`Page` with `header` in `src/ui.tsx`). The tab bar no longer floats: it touches both sides and the bottom of the screen (`Tabs`, given to `Page` as `tabs`). The home of a restaurant was seen on a phone, the grocery store was not.
- 2026-12-26, rituRajsinghchouhan: "Beauty Partner" opens the new salon side instead of the registration form. It needs a backend with `/beauty` and its migration.
- 2026-12-26, shubhamjamliya: one login for every partner, then the sign-up with documents and "My services" (`src/signup`), in place of the business buttons before login and the support-request form (`src/apply`, removed). Merged with `main` the same day: Fitness, Pet Care and Beauty also open from the sign-up, and the white sign-up pages follow the light look. New native library `react-native-image-picker`: run `npm install` and rebuild.
- 2026-12-26, shubhamjamliya: a grocery seller now logs out from the More tab, with the same question as a restaurant; the login box left the Store tab.
- 2026-12-26, shubhamjamliya: the main colour is now orange with charcoal top bars, in place of blue (`src/theme.ts`, `RequestOverlay.kt`). Checked in the browser preview, not on a phone.

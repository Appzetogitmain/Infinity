# Customer app

**Status:** In progress

## Done

- Splash with sound
- Login by phone code, connected to the backend
- Coupons & offers in the profile (`src/OffersScreen.tsx`): the Food coupons that work at every restaurant and the Mobility promo codes, from the server. A coupon of one restaurant shows only in its cart. Fitness has no list of codes for customers and a Grocery order takes no code yet, so theirs are not there: add them to `sources`
- Home, profile and offline screens, and pages for services, history, wallet, notifications, about, terms and privacy
- The street the phone is in is found at each start and shown on the home page. Food and Grocery deliver there until the customer picks another address. Mobility finds its pickup itself. The customer can also pick a place on a map or by search and save addresses (`src/LocationScreen.tsx`, `src/AddAddressScreen.tsx`)
- Place search and addresses come from Google through our server, and from the phone when the server has no answer (`src/PlaceSearch.tsx`). The new address of Beauty and Pet Care (`src/kit/Addresses.tsx`) can be searched, and fills in street, city and pincode. Tried in the browser preview, not on a phone yet
- Edit profile with a photo from the camera or gallery, email, date of birth and gender
- 12 themes in the colours of the home cards. A style that uses colours goes in `themed(() => ({ ... }))` of `src/ui.tsx`, or it stays teal
- 249 languages, in the app itself, so a change is instant and needs no internet
- Search of services on the home screen, and voice search on Android
- The logged-in user is remembered on the phone
- The Food and Grocery cards open their modules, and the Mobility card opens rides, parcels and rental ([M01](modules/M01-mobility.md))
- The Beauty card opens salons and booking ([M11](modules/M11-beauty.md)). Tried only in the browser preview with stand-in answers.
- The Pet Care card opens vets, clinics, groomers, dog walks, boarding and daycare ([M08](modules/M08-pet-care.md))
- The B2B card opens products, quotations and purchase orders for businesses ([M10](modules/M10-b2b.md)). Tried only in the browser preview with stand-in answers.
- The Warehousing card opens a page that says it runs in the Vendor app ([M09](modules/M09-warehousing.md)). Its Google Play line says "Coming soon"

## In progress

- The rebuilt Mobility screens ([M01](modules/M01-mobility.md)) need the backend of the same version. Payment was not tried on a phone. It cannot be tried in the browser preview.

## Next

- Open each other module from its home card when the module is built: add it to `built` in `App.tsx`
- Use one address book. The location page keeps its addresses with the user, and Food and Grocery deliver to the place picked there. Beauty and Pet Care also have the list of `src/kit/addressBook.ts`, and Mobility its own
- Give `src/kit` and the Food and Grocery modules the languages. They are in English. Food is red and Grocery is green, whatever theme is picked. Mobility follows the theme; its new texts wait for `npm run translate`
- Have the translations read by speakers. Only Hindi was read and corrected

## Blocked

- Photo, email, birth date, gender, addresses, theme and language are only on the phone, and logging out deletes them, until the backend stores them
- Bookings and notifications show no real data until their backend exists
- One wallet (`GET /wallet`) pays in every module. Adding money uses Razorpay and has not been tried with real keys.
- Login on the live server needs SMS keys. Test phones from the developer panel can log in without them after the next deployment ([core](core.md))
- The free map pictures are only for testing and light use. A busy app needs a paid provider ([decision 0005](../decisions/0005-maps-and-places.md)).

## Log

- 2026-12-30, ajaypanchal761: on the home page the location is the first line again and "Hello" is below it. Not seen on a phone yet.
- 2026-12-30, aman kuril: the Warehousing card is no longer "coming soon". It opens a page about the Vendor app (`src/modules/warehousing`). Customers still do not book Warehousing here, as in the PRD. Its texts are in English until they are added to `en.json` and `npm run translate` runs.
- 2026-12-29, ajaypanchal761: `FoodModule` and `FoodOrdersPage` take `onLocation`, which opens "Select a location" above them. Food no longer uses "Your addresses" (`src/kit/Addresses.tsx`); Beauty and Pet Care still do.
- 2026-12-29, ratneshranve: Laundry has a look of its own (`src/modules/laundry/look.tsx`, from `makeLook` like Fitness) and takes `onNotifications` from `App.tsx`. No new package.
- 2026-12-29, shubhamjamliya: every checkout hides a way to pay the admin switched off (`usePaymentModes()` in `src/kit/pay.ts`; a new checkout must use it). An amount still open after a ride can always be paid. Not tried on a phone.
- 2026-12-29, ratneshranve: the Laundry card opens the new module (`src/modules/laundry`), on `feature/M12-laundry`. No new package. Do not release it before the backend has the Laundry tables.
- 2026-12-29, shubhamjamliya: login and About show the **User app logo** from Business Setup (`src/brand.ts`); until one is saved, the login keeps its animation and About shows the Infinity sign. Needs the server deployed and a new build.
- 2026-12-29, shubhamjamliya: Grocery has coupons, cashback, campaigns and feedback ([M03](modules/M03-grocery.md)); the wallet lists a "Cashback" entry kind.
- 2026-12-28, ajaypanchal761: the profile has "Coupons & offers" next to the wallet, in place of Rewards, and no Payment methods. "Saved addresses" opens the location page (`LocationScreen`) above the profile. On the home page "Hello" is the first line and the location is below it. The new texts wait for `npm run translate`. Seen in the browser preview with stand-in answers, not on a phone yet.
- 2026-12-29, harsh: the B2B card opens B2B Procurement (branch `B2B`). It needs the backend of the same version and its migration.
- 2026-12-28, shubhamjamliya: the Wallet screen is real (balance, history, add money with Razorpay) and every checkout can pay from the wallet: Food, Grocery, salon visits and salon products are new. Needs a new app build; not tried with real Razorpay.
- 2026-12-28, harsh: Home Service & Repairs has new packages with native code: `react-native-svg`, `react-native-video`, `@react-native-clipboard/clipboard` and `@react-native-community/datetimepicker`. Run `npm install` and rebuild. Its fonts Inter, Outfit and Montserrat (Open Font License, about 4 MB) are in `res/font` and `MainApplication.kt`. The preview needed stand-ins in `web/` for the video and the date picker. iOS was not built.
- 2026-12-28, rituRajsinghchouhan: pages in Beauty open at once, without sliding (`isStill` of `Stack` and `Page` in `src/kit`; the other modules still slide). Its cards and banners fit every width: long names and prices wrap, small phones get smaller photos, tablets 3 or 4 salons in a row. Use `useWide()` in `beauty/parts.tsx` for the width. Checked in the browser from 320 to 600 px and with large text, not on a phone.
- 2026-12-28, rituRajsinghchouhan: Beauty products can be delivered: the customer chooses home or the salon, sees the delivery charge, the captain and the 4-digit code. Seen in the browser preview with made-up answers, not on a phone.
- 2026-12-28, rituRajsinghchouhan: the Shop tab of Beauty is a compact list with the description of each item; a tap opens all of it.
- 2026-12-28, ajaypanchal761: the clock of Food has its red on Android 12 and newer too: a theme item must be in both `values/styles.xml` and `values-v31/styles.xml`.
- 2026-12-28, ajaypanchal761: Food, Bookings: "Pay bill" opens the booking, where the customer pays online or from the wallet and can add what is missing. My Wallet in the profile is still a placeholder that shows ₹0.00: it does not read `/wallet` yet.
- 2026-12-28, ajaypanchal761: "Orders & bookings" in the profile opens a page (`FoodOrdersPage` of Food) with the tabs Orders and Bookings. It has only Food and Dining; other modules can add theirs. The History tab of the home page is still empty.
- 2026-12-28, ajaypanchal761: new native package `@react-native-community/datetimepicker` for the clock of the phone (Food, Dining): run `npm install` and rebuild. Its colour is the style `Clock` in `styles.xml`.
- 2026-12-28, pet care developer: Pet Care has a new first page, a page with all services and a bar at the bottom, in teal after a given design, and shows every service without a pet. Seen on a phone. Looking at the shop, stays and photographers without a pet needs the new server.
- 2026-12-28, shubhamjamliya: Home, search and All Services leave out modules an admin hid (`GET /modules`, read when the screen is made). Without an answer all are shown. Not tried on a phone.
- 2026-12-28, Ankit: `android/app/google-services.json` (Firebase project `infinity-817e0`) is in Git now, the same file in all three apps, so every build can get notifications. Builds before this cannot: install a new one. The private key of the server stays in the developer panel. Tried on an Oppo with Android 14 with test messages: they come with the app open, in the background and closed.
- 2026-12-28, rituRajsinghchouhan: the Beauty salon page shows all photos of the salon and those of services, packages and courses. The salon page is a service menu of cards in cream, dark green and gold, with a cart, and tabs that stay at the top (`SalonPage.tsx`, `SalonParts.tsx`). Beauty has its own green look with serif titles (`modules/beauty/parts.tsx`; `heading` in `kit/look.tsx`) and a bar at the bottom: Home, Bookings, Shop, Profile (`NavBar.tsx`), also on the salon page. Shop has the products, courses and packages of all salons nearby (`Market.tsx`); it needs a backend with `GET /beauty/market`. The wishlist opens from the first page and the profile.
- 2026-12-28, pet care developer: Pet Care has packs, sitting, training, a shop, transport, photo sessions, adoption, insurance and farm animals. Seen in the browser preview with a stand-in for the database, not on a phone.
- 2026-12-28, ratneshranve: on Node 22 `npm test` fails here with "Unknown file extension .ts", for every module. `node --experimental-strip-types --test` works, as in the script of the Vendor app. Not changed.
- 2026-12-28, ratneshranve: notifications (`src/notices.ts`, `NoticesPackage.kt`), for every module. They need `android/app/google-services.json` for `com.infinity.customer` (not in Git); without it the app works and gets none. New package `qrcode-generator` (no native code). Run `npm install` and rebuild. The Android code compiles; not tried on a phone. iPhone has no notifications yet.

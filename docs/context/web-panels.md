# Web panels

**Status:** In progress

## Done

- Public landing page at `/` (`src/landing`): one band draws the logo, carries the services and closes into the logo again. All words and the "In the app" marks (`ready`) are in `content.ts`: update them when a module is built. `phones.tsx` holds small copies of real app screens: update them when those screens change. The scripts for its pictures and fonts are in `design/landing`.
- Admin panel: login, dashboard, categories and module pages
- Food and Grocery admin pages connected to the API, except "Application Support Deposit" in Food. Pet Care has the pages of its first release ([M08](modules/M08-pet-care.md)). The other modules without a backend show "Coming soon".
- Food and Grocery admin pages connected to the API, except "Application Support Deposit" in Food. Fitness is on its branch. The other modules show "Coming soon".
- Shared parts for admin pages: `src/admin/look.tsx` (toolbar, table, tabs, switches, windows, photo field), `src/admin/metrics.tsx` (coloured boxes of a dashboard) and `src/admin/exports.ts` (print and CSV)
- Taxi section in the admin panel, connected to the API, except the pages marked "Screen only" (bulk uploads, deletion requests, required documents, driver duty report, push notifications and legal pages)
- Vendor panel at `/vendor`: login by phone and code, and all pages for Fitness
- Admin panel layout: **Global** has only what every module shares: Customers (all orders of every module, block or unblock), Captains, Categories, Roles; nothing about partners. No sidebar has dropdown groups: Global and every module show headings with their pages listed open (`sections` in `src/admin/menu.ts`, `AdminSidebar.tsx`). Each module has its own partners and orders: "Vendor App Sign-ups" in Food (restaurants), Grocery (sellers), Fitness, Pet Care and Beauty; "Partner Sign-ups" and "Contact Messages" for the six modules without an admin of their own (`src/admin/basicModules.ts`). Each of these modules also edits the papers its partners upload ("Vendor App Documents", or "Partner Documents" in the six): its own list and the one asked of every partner, which is shared by all modules. The Global Dashboard no longer counts waiting sign-ups. There is no global Partner Applications, Vendors or Orders page any more.
- Developer panel: login, system health, module switches and keys
- Developer panel page "Order Sounds": hear, choose, add and delete the sound that rings for a new order. Checked in a browser with stand-in API answers, not yet against the real server.
- Beauty admin pages: dashboard, visits, salons with approval and commission, settings. Tried in a browser with stand-in API answers only.

## In progress

- Nothing

## Next

- Food and Grocery in the vendor panel

## Blocked

- Nothing

## Log

- 2026-12-28, ratneshranve: Fitness: admin pages for services, trainers, packages, coupons and reports, and `/vendor` pages for services, bookings and reports. The menu of `/vendor` follows from the services and the role. The admin pages were not tried with a real admin login.
- 2026-12-28, ratneshranve: `/vendor` has a login by phone and code (`src/vendor`) and the whole panel for owners of a gym (`src/modules/fitness/vendor`). Another module is plugged in in `VendorPanel.tsx`. `ImageField` of `src/admin/look.tsx` takes `upload`, for pages outside the admin panel. Seen in a browser with made-up answers.
- 2026-12-28, shubhamjamliya: partners left Global. Each module has its own partner document page, and module menus list their pages open. Checked in a browser with stand-in API answers, not against the real server.
- 2026-12-28, shubhamjamliya: the Taxi driver pages are in Captain Management too. All Captains is one row per approved captain with their jobs, rides, food deliveries and both balances; ride live map, reviews, owing drivers, cash rules and withdrawals are tabs of the captain pages. Removed from the Taxi menu without a replacement, as they had no backend: account deletion requests, bulk driver upload, driver duty report. Ride money (wallet) and delivery money (Food payouts) are still two separate balances.
- 2026-12-28, shubhamjamliya: Global has one heading, **Captain Management**, with one page for each job (`src/admin/captainPages.tsx`). Food and Grocery captain pages are merged; the chosen services are a tab of All Captains. Removed the Grocery pages that could never show data and its second partner list. Delivery history, performance, cash and payouts still count Food orders only. Replaces the captain headings of the earlier entry.
- 2026-12-28, shubhamjamliya: the captain pages of Food (Delivery Partners and their settlements) and of Grocery (Delivery Management) are in Global > Captains now (`src/admin/captainPages.ts`); old addresses redirect (`movedPages.ts`). The Taxi section keeps its driver pages. The pages still use the Food and Grocery APIs, so they need those modules switched on.
- 2026-12-28, shubhamjamliya: the captain pages (Global and Taxi) only show the chosen services; the admin no longer ticks them. This replaces the earlier entry about ticking on approval.
- 2026-12-28, shubhamjamliya: Global > Captains shows delivery beside the ride ticks, and approving a captain there now ticks all ride services. Approving in the Food, Grocery or Taxi pages does not. No server change.
- 2026-12-28, shubhamjamliya: rearranged the admin panel by module and added Global > Customers and Captains. The module admin menus of Food, Grocery, Fitness, Pet Care and Beauty got one or two entries each. Typecheck and lint pass; not clicked through in a browser.
- 2026-12-28, pet care developer: Pet Care pages for boarding, daycare and missing updates, and the boarding rules under Prices & Rules. Checked in a browser with a stand-in for the database.
- 2026-12-28, pet care developer: Pet Care pages for bookings, walks, incidents, reviews, partner payments, and prices and rules. Checked in a browser with a stand-in for the database.
- 2026-12-28, rituRajsinghchouhan: Beauty admin: a page for packages, products and courses, the check of a clinic licence for laser, and three new settings.
- 2026-12-26, pet care developer: first Pet Care pages: dashboard, partners, approvals and support. Its applications left the global page "Vendors". Checked in a browser with a stand-in for the database.
- 2026-12-26, rituRajsinghchouhan: added the Beauty admin pages (`src/modules/beauty`).
- 2026-12-26, ratneshranve: Fitness has a page "Trainers & Coaches" to check certificates and who may teach children, on `feature/M07-fitness-release-2`.
- 2026-12-26, ratneshranve: Fitness has a page "Activities & Pictures" for the tiles of the Customer app. Not tried with a real admin login.
- 2026-12-26, ratneshranve: added the Fitness section: dashboard, venues, approvals, bookings, waitlist, memberships and payouts, on `feature/M07-fitness`. The page "Vendors" no longer lists Fitness; messages about it are under Fitness, Contact Messages. Seen in a browser with made-up answers only.
- 2026-12-26, shubhamjamliya: added the admin page "Partner Applications" (People). The "Vendors" page now holds only older registrations and contact messages.
- 2026-12-26, shubhamjamliya: the admin's module dropdown moved from the top bar to the sidebar, as a small orange button above "Global". On a collapsed sidebar a gear button opens it.
- 2026-12-26, shubhamjamliya: the public page at "/" scrolls by itself and starts over at the end; a click or tap stops it and the next starts it (`landing/autoScroll.ts`). It waits for the visitor when the device asks for less motion.
- 2026-12-26, shubhamjamliya: the developer panel has a "Website Sound" page: the sound added there plays in a loop on the public page at "/", where a speaker button stops it for that visitor (`landing/sound.ts`). A browser starts it only after the visitor's first click, tap or key press. Upload it on the live panel: a file uploaded from a PC stays on that PC. Not deployed, and not yet tried with a real upload.
- 2026-12-25, Ankit: made the landing page new, white with one moving band drawn with WebGL (no new package). Browsers without a graphics card get the same band from an ordinary canvas (`ribbon/plain.ts`). The services and the three phones also move with a sideways swipe (`swipeThrough` in `motion.ts`). On upright screens every step of the order slides to another phone, the sections stand 72 px apart, and the last vehicles drive with equal space between them. Every device gets the same animation, also with "reduce motion" on and on a phone held sideways, as Ankit asked. Checked in Chrome and in the engines of Safari and Firefox on a PC, and in Chrome on an Android phone; not yet on an iPhone; not deployed.
- 2026-12-25, shubhamjamliya: added the landing page at `/`, which used to go to `/admin`; other unknown addresses still do. It calls no API, has no sign-up or contact form and no store links yet. Checked in Chrome at 340, 390, 820 and 1366 wide; not deployed.
- 2026-12-25, shubhamjamliya: the developer panel got "Order Sounds" (`src/developer/pages/OrderSounds.jsx`), the sound that rings for a new order. It previews the built-in one from `frontend/public/sounds/order_chime.wav`.
- 2026-12-25, shubhamjamliya: the global page "Vendors" (`src/admin/Vendors.tsx`) shows the registrations from the Vendor app for the nine businesses without a module, and messages of the contact form about them. It reads the support requests of core with the kind `enquiry`.
- 2026-12-25, Aman: the Taxi section got pages for the own-price range, services in the app, banners and quick messages. Pictures there are uploaded now, not linked.
- 2026-12-24, shubhamjamliya: all Food and Grocery admin pages share one look, from the shared parts above; use them for other modules too. Loading is now a blue spinner with "Loading...", and a small "Updating..." badge while a filter changes. `useLoad` ignores an answer that arrives after a newer request and returns `isUpdating`. The filters of a dashboard stand beside its first heading (`filters` of `MetricGrid`), without a row of their own.
- 2026-12-24, ajaypanchal761: moved the admin module switcher from the sidebar to a dropdown in the header, on every screen size. Short module names are in `moduleNames` in `src/admin/menu.ts`, which replaces `moduleTabs`.
- 2026-12-24, Aman: added the Taxi section. Admins approve drivers for each service, set all fares and answer withdrawals there. Shared admin parts are in `src/admin/kit.tsx`.
- 2026-12-24, shubhamjamliya: connected the Food admin pages.
- 2026-12-23, Ankit: created this file from the state of the code.

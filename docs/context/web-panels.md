# Web panels

**Status:** In progress

## Done

- Public landing page at `/` (`src/landing`): one band draws the logo, carries the services and closes into the logo again. All words and the "In the app" marks (`ready`) are in `content.ts`: update them when a module is built. `phones.tsx` holds small copies of real app screens: update them when those screens change. The scripts for its pictures and fonts are in `design/landing`.
- Admin panel: login, dashboard, categories and module pages
- Food and Grocery admin pages connected to the API, except "Application Support Deposit" in Food. Pet Care has the pages of its first release ([M08](modules/M08-pet-care.md)). The other modules without a backend show "Coming soon".
- Food and Grocery admin pages connected to the API, except "Application Support Deposit" in Food. Fitness is on its branch. The other modules show "Coming soon".
- Shared parts for admin pages: `src/admin/look.tsx` (toolbar, table, tabs, switches, windows, photo field), `src/admin/metrics.tsx` (coloured boxes of a dashboard) and `src/admin/exports.ts` (print and CSV)
- Taxi section in the admin panel, connected to the API, except the pages marked "Screen only" (bulk uploads, deletion requests, required documents, driver duty report, push notifications and legal pages)
- Vendor panel at `/vendor`: login by phone and code, all pages for Fitness, and Warehousing for sellers and warehouses ([M09](modules/M09-warehousing.md))
- Admin panel layout: **Global** has only what every module shares: Customers (all orders of every module, block or unblock), Captains, Categories, Roles; nothing about partners. Customer pages are only in Global > Customers (`src/admin/customerPages.tsx`): the list with filters, export and each customer's addresses, grocery cash block and balance; complaints (Food) and customer wallets. Global shows headings with their pages listed open, except **Captain Management** and **Content & Policies**, which are each one button (`sections` in `src/admin/menu.ts`). Grocery lists its pages open under headings (`listGroups`), except **Orders**, a button under "Order Management". Other modules keep buttons that open their pages. Each module has its own partners and orders: "Vendor App Sign-ups" in Food (restaurants), Grocery (sellers), Fitness, Pet Care and Beauty; "Partner Sign-ups" and "Contact Messages" for the six modules without an admin of their own (`src/admin/basicModules.ts`). Each of these modules also edits the papers its partners upload ("Vendor App Documents", or "Partner Documents" in the six): its own list and the one asked of every partner, which is shared by all modules. The Global Dashboard no longer counts waiting sign-ups. There is no global Partner Applications, Vendors or Orders page any more.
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

- 2027-01-02, aman kuril: Pet Care admins can end a booking or stay that was never finished, Taxi trips show the cancellation fee, and Warehousing shows the right last day to decide on a return.
- 2026-12-31, ratneshranve: `admin/partners/Review.tsx` also exports `PaperList`, the papers with an answer for each, for a module that shows them in its own window. `ReviewWindow` is as before.
- 2026-12-31, ratneshranve: Global > Captain Management has a **Laundry** tab in Order Assignments, Delivery History, Order Help and Performance & Ratings. A tab can be linked: `?tab=Laundry` (`admin/tabbed.tsx`).
- 2026-12-31, ratneshranve: the general chart and list parts of Food are in `src/admin/board` now, for every module: `charts`, `columns`, `tiles`, `bars` and `lists` came from Food, which imports them from there and looks the same. New beside them: `panels.tsx` (the tiles of a module dashboard), `summary.tsx` (overview pages) and `periods.ts`. Laundry uses them; Fitness is next.
- 2026-12-30, shubhamjamliya: **Global > Staff** has **Admins** (full access), **Module Admins** (one whole module: name, email, password), **Role Based Admins** and **Roles**. Each page lists only its own kind (`admin/staff/kinds.ts`). A module admin sees only that module: no Global button, pages or search results (`admin/access.ts`).
- 2026-12-30, shubhamjamliya: `MetricGrid` takes an optional `onPick`, so a dashboard can open a window from a box in place of the page of the box. The other dashboards are as before. `Window` takes an optional `overPage`: it is centred beside the admin sidebar, not on the whole screen. A page with a white and a dark look calls `useThemedPage()` (`admin/pageLook.ts`): the header then shows the switch, and `admin/night.css` turns the colour variables dark for header and page. Only the Food dashboard has it. A page marked `bare` in a module menu has no white frame. The header search has a clearer border.
- 2026-12-30, for shubhamjamliya: Beauty admin has Reports, Payments, Settlements, Withdrawal Requests, Coupons, Reviews and Product Deliveries. Opened in a browser with stand-in answers only. They need the migration `20270113090000_beauty_admin_money`.
- 2026-12-30, for shubhamjamliya: Healthcare admin has Reports, Payments, Settlements, Withdrawal Requests, Coupons, Reviews. Opened in a browser with stand-in answers only. They need the migration `20270114090000_healthcare_admin_money`.
- 2026-12-30, shubhamjamliya: Google's map script is loaded in one place now, `shell/googleMaps.ts`, for Rides and the Food maps. The panel maps need the **Google Maps browser key** from the developer panel; without it the Food maps take the server key and Rides shows the free map. A page that draws its own heading says `noHeading` in the module's menu (Food's Delivery Zones). In Global the module button of the sidebar is outline only, so only Global looks chosen.
- 2026-12-30, for shubhamjamliya: Healthcare admin has the pages Banners and App Home Page.
- 2026-12-30, rituRajsinghchouhan: Healthcare admin has the page Ambulances. The switch for medical records in the developer panel is now also for chat.
- 2026-12-29, rituRajsinghchouhan: Healthcare admin has the page Home Care and Check-ups. The developer panel has the section Healthcare: the Agora keys, and the switch for medical records, which stays off until the compliance is signed off.
- 2026-12-29, rituRajsinghchouhan: Healthcare has its own admin pages and is no longer in `basicModules.ts`.
- 2026-12-29, harsh: long admin pages with many upload buttons no longer make the whole window scroll (`relative` on `main` and on the label of `ImageField`). Home Service > Banners has "Remove banner" for the banner further down the first page.
- 2026-12-29, shubhamjamliya: **Ride Commission** left Global > Captain Commission for the Taxi menu (Finance & Settlements); Global keeps Delivery Commission. The old address redirects.
- 2026-12-29, shubhamjamliya: the developer panel sidebar now looks like the admin one: the same logo (from Business Setup), **Infinity Developer** over **Control panel** and the same rows. **Log out** is only in the header's account menu. Tried in a browser with stand-in answers only.
- 2026-12-29, shubhamjamliya: In Food and Grocery "Delivery Fee" is now **User Side Delivery Fee**. Food's read-only **Payment Gateway Settings** page is removed; the keys are set in the developer panel.
- 2026-12-29, shubhamjamliya: The Grocery admin menu has the heading **Finance Management**, with a new **Seller Settlements** page like the restaurant one.
- 2026-12-29, shubhamjamliya: The Food admin menu has the heading **Finance Management**: Restaurant Commissions, Platform Rates & Fees, Delivery Fee (the old "User Side"), Restaurant Settlements and Withdrawal Requests. The pages and their addresses are the same.
- 2026-12-29, shubhamjamliya: The Global sidebar keeps **Captain Management** closed behind one button, and in the Grocery menu **Orders** is one too, like Food's; its other pages stay listed open. Each opens by itself on its own page.
- 2026-12-29, shubhamjamliya: Removed **Ride Passengers** from Global > Customers, as it repeated All Customers and Customer Wallets. All Captains now shows one **Wallet** figure; it still showed the two old ones.
- 2026-12-29, shubhamjamliya: Global has the new heading **Captain Wallet** (All Wallets, Withdrawal Requests, Wallet Rules). It replaces **Cash Collection** and **Captain Payouts**; the old Food and Ride money pages and the Grocery cash limit page are removed.
- 2026-12-29, warehousing developer: Warehousing has invoices, returns, counts, transfers, packing jobs, cold rooms and renting. Admin has Storage Invoices.
- 2026-12-29, warehousing developer: the vendor panel is for more than one business now. After the login a partner chooses Fitness or Warehousing (`/vendor/businesses`), and the last choice opens again. `vendorApi` takes a `key` for `Idempotency-Key`. New package `qrcode-generator`, for labels: run `npm install`. Note: `Window` in `admin/look.tsx` is a form itself, so never put a form inside it; the page then reloads.
- 2026-12-29, shubhamjamliya: Global > Settings > **Cancellation Rules** now covers every service: partners on the left, rules on the right (`admin/settings/Cancellation.tsx`, card in `admin/cancelCard.tsx`). Food, Rides, Beauty and Pet Care can be changed; Grocery, Home Services and Fitness have fixed rules and only show them.
- 2026-12-29, harsh: Home Service has a new page, Category Boxes, and its Banners page also changes the second banner of the app's first page. It needs the backend with `/home-services/admin/boxes`.
- 2026-12-29, harsh: B2B has an admin of its own (`frontend/src/modules/b2b`), so it is no longer in `basicModules.ts`. Partner sign-ups moved from its first page to Suppliers > Verification.
- 2026-12-28, ratneshranve: Fitness has one page for approvals, **Joining Requests**: new gym partners with their papers and services in one answer, services added later (all at once or one by one), sign-ups without a gym yet, and rejected ones. Service Approvals, Vendor App Sign-ups and Waitlist are gone from its menu: their addresses open the merged pages (`movedPages.ts`). Commission and approval of each service are also under All Gym Partners. Vendor App Documents is now **Papers to Ask For**. Needs the new backend.
- 2026-12-28, ratneshranve: the Fitness menu of the admin panel has headings as in Food, starting with **Gym Partner Management**, and its pages say "gym partner" in place of "venue". The addresses are the same. The labels of the menu are what a role is allowed to open: no role was saved when they changed.
- 2026-12-28, shubhamjamliya: Global > Customers has a new page "Customer Wallets": every customer's wallet amount, with history and Add money. "Ride Balances" is now called "Ride Passengers".
- 2026-12-28, shubhamjamliya: removed the Global > Customers pages that could never show data: Customer Complaints and Subscribed Users (no app or website sends them), Support Deposits, Deletion Requests and Bulk Upload (no server). The server routes stay.
- 2026-12-28, shubhamjamliya: removed **Locations** and **Franchise** from Global > Setup (empty pages with no backend).
- 2026-12-28, harsh: the Home Service admin has the menu of the Doormeets admin with 15 new pages, and its own small map (`home-services/admin/Map.tsx`, Leaflet), as modules cannot share the one of Rides. Seen in a browser with made-up answers.
- 2026-12-28, harsh: Home Service admin: new pages for withdrawals and for the texts and sections of the app pages (`Editor.tsx` edits any of them), and options, visits and page sections on each service. Not seen in a browser: it needs an admin login.
- 2026-12-28, shubhamjamliya: the Infinity brand is only in the admin sidebar (red logo, links to the Global dashboard), not in the top bar.
- 2026-12-28, rituRajsinghchouhan: Beauty > Settings has "Home delivery of products": how far, the charge and the pay of the captain. All are 0 at first, which means no home delivery.
- 2026-12-28, rituRajsinghchouhan: Beauty has a page "Items on sale": an admin writes the description of products, courses and packages.
- 2026-12-28, ajaypanchal761: Food, Dining Book and Dining Review/Rating load again every 10 seconds, and bills paid from the wallet have their own payment name and filter.
- 2026-12-28, ajaypanchal761: Food, Dining List: "GST on bills" sets one GST for the dining bills of every restaurant.
- 2026-12-28, shubhamjamliya: the module box of the admin sidebar opens its list when the mouse is over it; a click still works.
- 2026-12-28, shubhamjamliya: **Modules Toggle** is now one switch card for each module (shown or hidden for customers). The category form and table are removed; the category API stays. Needs the new backend.
- 2026-12-28, shubhamjamliya: renamed the Global page **Categories** to **Modules Toggle** (button and title; same address and content).
- 2026-12-28, shubhamjamliya: added `start-all.bat` in the root (with `start-all.mjs`), which runs the backend, the web panels and the three apps in the browser in one terminal. The panels it starts use the backend on the PC (`API_TARGET`), not the live server.
- 2026-12-28, shubhamjamliya: Rides has the heading **Rider Fee Management**: the three fare pages (User Side) and **Riders: Commission**. Commission is changed only there; a new fare starts at 0. No server change.
- 2026-12-28, shubhamjamliya: Grocery has the same **Delivery Fee Management** heading: **User Side** (moved off Fees & Order Limits) and **Delivery Men** (the Delivery Boy Commission page). No server change.
- 2026-12-28, shubhamjamliya: Food has the heading **Delivery Fee Management**: **User Side** (fee by distance, smallest and largest fee, free delivery) and **Delivery Men** (commission of delivery boys and the extra on big orders). These are set nowhere else. Delivery & Platform Fees is now **Platform Fees & Limits**. Replaces the Food part of the entry below. No server change.
- 2026-12-28, shubhamjamliya: Food and Grocery each have a **Delivery Boy Commission** page (what a delivery boy earns for an order). Food: base, per km and the extra on big orders, moved off Delivery & Platform Fees. Grocery: a fixed pay per order, which had no screen before. Ride commission stays on Ride Fares and Parcel Delivery Fees. No server change.
- 2026-12-28, shubhamjamliya: Global has the headings **Content & Policies** and **Settings** in the sidebar, one button for each page, instead of one page with tabs each. Old Food addresses open the matching page. No server change.
- 2026-12-28, shubhamjamliya: removed the **Money** heading of Global (Commission, Payments, Settlements, Coupons, Memberships: empty pages with no backend). The dashboard money cards open Reports & Analytics. Module money pages are unchanged.
- 2026-12-28, shubhamjamliya: Global > Reports & Analytics has an Overall tab (orders and sales of each module) and a tab of each module's own report pages, which stay in the module menus too.
- 2026-12-28, shubhamjamliya: Food's CMS pages and settings moved to Global > Content and Global > Settings, as tabs. They are still saved as Food data.
- 2026-12-28, shubhamjamliya: Food's Notifications moved to Global > Notifications (it is still saved by the Food API). Food's Help & Support heading is gone; Ratings & Reviews is under Restaurants.
- 2026-12-28, shubhamjamliya: with VITE_API_URL=/api/v1 in frontend/.env, the local panels use the live server through the Vite dev server (`API_TARGET` chooses another). The live server refuses direct calls from localhost.
- 2026-12-28, shubhamjamliya: support tickets, contact messages, admin users and roles, and safety left the module menus for Global (`src/admin/sharedPages.tsx`); old addresses redirect. The ticket list shows every module with a filter; ride tickets are a tab of it, being a system of their own. A role can now be given any module. Checked in a browser with stand-in API answers.
- 2026-12-28, shubhamjamliya: the Infinity brand is only in the admin sidebar (the logo of the apps, also the favicon; links to the Global dashboard), not in the top bar.
- 2026-12-28, shubhamjamliya: the admin top bar shows the open module's icon in its colour and has a smaller search bar; dashboards have no heading card.
- 2026-12-28, rituRajsinghchouhan: the Beauty admin has a page Banners for the pictures on the first page of Beauty in the Customer app.
- 2026-12-28, shubhamjamliya: the sidebar module box is its own list (`src/admin/ModuleSwitcher.tsx`), a popover that slides out over the page beside the sidebar, with an icon and colour for each module, and the sidebar shows no scrollbar. The list starts with Food, then Grocery.
- 2026-12-28, pet care developer: Pet Care pages for packs, sitting, training, transport, photo sessions, farm visits, shop, adoption and insurance, and a pause for partners. Checked in a browser with a stand-in for the database.
- 2026-12-28, shubhamjamliya: the sidebar module box has no Global entry, shows each module in its own colour, and in Global opens the last module used.
- 2026-12-28, ratneshranve: Fitness: admin pages for services, trainers, packages, coupons and reports, and `/vendor` pages for services, bookings and reports. The menu of `/vendor` follows from the services and the role. The admin pages were not tried with a real admin login.
- 2026-12-28, ratneshranve: `/vendor` has a login by phone and code (`src/vendor`) and the whole panel for owners of a gym (`src/modules/fitness/vendor`). Another module is plugged in in `VendorPanel.tsx`. `ImageField` of `src/admin/look.tsx` takes `upload`, for pages outside the admin panel. Seen in a browser with made-up answers.
- 2026-12-28, shubhamjamliya: customer pages left the Food, Grocery and Taxi menus for Global; old addresses redirect. Closed menu buttons are back everywhere except Grocery.
- 2026-12-28, shubhamjamliya: partners left Global. Each module has its own partner document page, and the Grocery menu lists its pages open. Checked in a browser with stand-in API answers, not against the real server.
- 2026-12-28, shubhamjamliya: the Taxi driver pages are in Captain Management too. All Captains is one row per approved captain with their jobs, rides, food deliveries and both balances; ride live map, reviews, owing drivers, cash rules and withdrawals are tabs of the captain pages. Removed from the Taxi menu without a replacement, as they had no backend: account deletion requests, bulk driver upload, driver duty report. Ride money (wallet) and delivery money (Food payouts) are still two separate balances.
- 2026-12-28, shubhamjamliya: Global has one heading, **Captain Management**, with one page for each job (`src/admin/captainPages.tsx`). Food and Grocery captain pages are merged; the chosen services are a tab of All Captains. Removed the Grocery pages that could never show data and its second partner list. Delivery history, performance, cash and payouts still count Food orders only. Replaces the captain headings of the earlier entry.
- 2026-12-28, harsh: Home Service has its own admin menu in place of the basic one, keeping Partner Sign-ups and Contact Messages ([M04](modules/M04-home-services.md)), on `feature/M04-home-services`. Not tried against a database.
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
- 2026-12-28, ajaypanchal761: Dining List has the button "Dining requests": approve with a commission, or reject with a reason. The page looks for new requests every 10 seconds.
- 2026-12-28, ajaypanchal761: Food has a new group "Dining" with Dining List, Dining Book and Dining Review/Rating (`src/modules/food/admin/Dining.tsx`). Checked in a browser with stand-in answers, not with the real server.
- 2026-12-26, shubhamjamliya: the admin's module dropdown moved from the top bar to the sidebar, as a small orange button above "Global". On a collapsed sidebar a gear button opens it.

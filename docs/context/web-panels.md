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
- Admin panel layout: **Global** has only what every module shares: Customers (all orders of every module, block or unblock), Captains, Categories, Roles; nothing about partners. Customer pages are only in Global > Customers (`src/admin/customerPages.tsx`): the list with filters, export and each customer's addresses, grocery cash block and balance; complaints (Food), customer wallets and ride passengers. Global and Grocery show headings with their pages listed open (`sections` in `src/admin/menu.ts`; `listGroups` in a module's menu). Other modules keep buttons that open their pages. Each module has its own partners and orders: "Vendor App Sign-ups" in Food (restaurants), Grocery (sellers), Fitness, Pet Care and Beauty; "Partner Sign-ups" and "Contact Messages" for the six modules without an admin of their own (`src/admin/basicModules.ts`). Each of these modules also edits the papers its partners upload ("Vendor App Documents", or "Partner Documents" in the six): its own list and the one asked of every partner, which is shared by all modules. The Global Dashboard no longer counts waiting sign-ups. There is no global Partner Applications, Vendors or Orders page any more.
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

- 2026-12-29, shubhamjamliya: one **Business Setup** page with the logo; **Brand & Contact** is gone. The saved logo shows in the admin sidebar and login, the vendor panel and the browser tab. A logo uploaded on a PC is not on the live server: upload it there.
- 2026-12-29, shubhamjamliya: Global: Modules Toggle and Notifications are under **Settings**; the **Setup** heading is gone.
- 2026-12-29, shubhamjamliya: new design for Global > Customer Wallets (totals, search, a wallet window with history). It does not take off more than the wallet holds; the server still allows it. Tried in a browser with stand-in answers only.
- 2026-12-29, shubhamjamliya: Grocery admin: coupon discount on the order window and in the reports; the notes of the order and payment lists no longer say every order is cash.
- 2026-12-29, shubhamjamliya: removed three Grocery seller pages: "Sign-up Documents" (no app read its list), "Seller Approvals" (the same as the Pending and Rejected tabs of All Sellers) and "Seller Complaints" (no app can send one).
- 2026-12-29, shubhamjamliya: Global > Settings > Business Setup and Brand & Contact are no longer saved inside Food. Grocery's own "Store Setup & Settings" page is removed, and printed Grocery orders take the company from Global.
- 2026-12-28, shubhamjamliya: Global > Customers has a new page "Customer Wallets": every customer's wallet amount, with history and Add money. "Ride Balances" is now called "Ride Passengers".
- 2026-12-28, shubhamjamliya: removed the Global > Customers pages that could never show data: Customer Complaints and Subscribed Users (no app or website sends them), Support Deposits, Deletion Requests and Bulk Upload (no server). The server routes stay.
- 2026-12-28, shubhamjamliya: removed **Locations** and **Franchise** from Global > Setup (empty pages with no backend).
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

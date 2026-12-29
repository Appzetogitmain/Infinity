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

- 2026-12-29, warehousing developer: Warehousing has invoices, returns, counts, transfers, packing jobs, cold rooms and renting. Admin has Storage Invoices.
- 2026-12-29, warehousing developer: the vendor panel is for more than one business now. After the login a partner chooses Fitness or Warehousing (`/vendor/businesses`), and the last choice opens again. `vendorApi` takes a `key` for `Idempotency-Key`. New package `qrcode-generator`, for labels: run `npm install`. Note: `Window` in `admin/look.tsx` is a form itself, so never put a form inside it; the page then reloads.
- 2026-12-29, shubhamjamliya: Global > Settings > **Cancellation Rules** now covers every service: partners on the left, rules on the right (`admin/settings/Cancellation.tsx`, card in `admin/cancelCard.tsx`). Food, Rides, Beauty and Pet Care can be changed; Grocery, Home Services and Fitness have fixed rules and only show them.
- 2026-12-29, shubhamjamliya: **Push Messages** and **Notification Templates** are gone from Settings: no app showed them. Their server routes stay. Make one notifications page for every service when the apps can show messages.
- 2026-12-29, shubhamjamliya: new **Settings > Payment Modes** (online, cash, wallet). **Notifications** is now **Broadcast Notifications**, with Partners and Captains. No app reads broadcasts, Push Messages or Notification Templates yet.
- 2026-12-29, shubhamjamliya: in the Global sidebar **Content & Policies** is one button, closed until it is opened (`closedIcon` in `admin/menu.ts`).
- 2026-12-29, ratneshranve: the admin panel has all Laundry pages (`src/modules/laundry`) in place of "Coming soon", on `feature/M12-laundry`. Seen in a browser with the real API and an in-memory database. `/vendor` has no Laundry pages: shops use the Vendor app.
- 2026-12-29, shubhamjamliya: Global > **Ride Commission** has three tables, Ride, Parcel and Outstation, each with the fare and the commission. **Change** opens a popup.
- 2026-12-29, shubhamjamliya: Global has the heading **Captain Commission**: **Ride Commission** (the Taxi page, one commission for each fare) and **Delivery Commission** (one for every service, the fields of the old Food page). The pay pages of Food and Grocery and the field in Beauty Settings are gone. On a PC Delivery Commission works only after the server is deployed.
- 2026-12-29, shubhamjamliya: Business Setup has one upload box for each of the five logos. A place with none shows the brand logo, or the Infinity sign (`/favicon.png`). The partner panel uses the restaurant & partner logo.
- 2026-12-29, shubhamjamliya: one **Business Setup** page with the logo; **Brand & Contact** is gone. The saved logo shows in the admin sidebar and login, the vendor panel and the browser tab. A logo uploaded on a PC is not on the live server: upload it there.
- 2026-12-29, shubhamjamliya: Global: Modules Toggle and Notifications are under **Settings**; the **Setup** heading is gone.
- 2026-12-29, shubhamjamliya: new design for Global > Customer Wallets (totals, search, a wallet window with history). It does not take off more than the wallet holds; the server still allows it. Tried in a browser with stand-in answers only.
- 2026-12-29, shubhamjamliya: Grocery admin: coupon discount on the order window and in the reports; the notes of the order and payment lists no longer say every order is cash.
- 2026-12-29, shubhamjamliya: removed three Grocery seller pages: "Sign-up Documents" (no app read its list), "Seller Approvals" (the same as the Pending and Rejected tabs of All Sellers) and "Seller Complaints" (no app can send one).
- 2026-12-29, shubhamjamliya: Global > Settings > Business Setup and Brand & Contact are no longer saved inside Food. Grocery's own "Store Setup & Settings" page is removed, and printed Grocery orders take the company from Global.
- 2026-12-29, pet care testing: in the review of a sign-up "Approve partner" is grey until every document has an answer, and the page says how many wait. For all services.
- 2026-12-29, harsh: Home Service has a new page, Category Boxes, and its Banners page also changes the second banner of the app's first page. It needs the backend with `/home-services/admin/boxes`.
- 2026-12-29, harsh: B2B has an admin of its own (`frontend/src/modules/b2b`), so it is no longer in `basicModules.ts`. Partner sign-ups moved from its first page to Suppliers > Verification.
- 2026-12-28, ratneshranve: Fitness has one page for approvals, **Joining Requests**: new gym partners with their papers and services in one answer, services added later (all at once or one by one), sign-ups without a gym yet, and rejected ones. Service Approvals, Vendor App Sign-ups and Waitlist are gone from its menu: their addresses open the merged pages (`movedPages.ts`). Commission and approval of each service are also under All Gym Partners. Vendor App Documents is now **Papers to Ask For**. Needs the new backend.
- 2026-12-28, ratneshranve: the Fitness menu of the admin panel has headings as in Food, starting with **Gym Partner Management**, and its pages say "gym partner" in place of "venue". The addresses are the same. The labels of the menu are what a role is allowed to open: no role was saved when they changed.
- 2026-12-28, shubhamjamliya: Global > Customers has a new page "Customer Wallets": every customer's wallet amount, with history and Add money. "Ride Balances" is now called "Ride Passengers".
- 2026-12-28, shubhamjamliya: removed the Global > Customers pages that could never show data: Customer Complaints and Subscribed Users (no app or website sends them), Support Deposits, Deletion Requests and Bulk Upload (no server). The server routes stay.
- 2026-12-28, shubhamjamliya: removed **Locations** and **Franchise** from Global > Setup (empty pages with no backend).
- 2026-12-28, harsh: the Home Service admin has the menu of the Doormeets admin with 15 new pages, and its own small map (`home-services/admin/Map.tsx`, Leaflet), as modules cannot share the one of Rides. Seen in a browser with made-up answers.

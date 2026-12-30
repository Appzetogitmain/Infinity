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

- 2026-12-30, for shubhamjamliya: Healthcare admin has the pages Banners and App Home Page.
- 2026-12-30, rituRajsinghchouhan: Healthcare admin has the page Ambulances. The switch for medical records in the developer panel is now also for chat.
- 2026-12-29, rituRajsinghchouhan: Healthcare admin has the page Home Care and Check-ups. The developer panel has the section Healthcare: the Agora keys, and the switch for medical records, which stays off until the compliance is signed off.
- 2026-12-29, rituRajsinghchouhan: Healthcare has its own admin pages and is no longer in `basicModules.ts`.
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
- 2026-12-29, shubhamjamliya: **Push Messages** and **Notification Templates** are gone from Settings: no app showed them. Their server routes stay. Make one notifications page for every service when the apps can show messages.
- 2026-12-29, shubhamjamliya: new **Settings > Payment Modes** (online, cash, wallet). **Notifications** is now **Broadcast Notifications**, with Partners and Captains. No app reads broadcasts, Push Messages or Notification Templates yet.
- 2026-12-29, shubhamjamliya: in the Global sidebar **Content & Policies** is one button, closed until it is opened (`closedIcon` in `admin/menu.ts`).
- 2026-12-29, ratneshranve: the admin panel has all Laundry pages (`src/modules/laundry`) in place of "Coming soon", on `feature/M12-laundry`. Seen in a browser with the real API and an in-memory database. `/vendor` has no Laundry pages: shops use the Vendor app.
- 2026-12-29, shubhamjamliya: Global > **Ride Commission** has three tables, Ride, Parcel and Outstation, each with the fare and the commission. **Change** opens a popup.
- 2026-12-29, shubhamjamliya: Global has the heading **Captain Commission**: **Ride Commission** (the Taxi page, one commission for each fare) and **Delivery Commission** (one for every service, the fields of the old Food page). The pay pages of Food and Grocery and the field in Beauty Settings are gone. On a PC Delivery Commission works only after the server is deployed.
- 2026-12-29, shubhamjamliya: Business Setup has one upload box for each of the five logos. A place with none shows the brand logo, or the Infinity sign (`/favicon.png`). The partner panel uses the restaurant & partner logo.
- 2026-12-29, shubhamjamliya: one **Business Setup** page with the logo; **Brand & Contact** is gone. The saved logo shows in the admin sidebar and login, the vendor panel and the browser tab. A logo uploaded on a PC is not on the live server: upload it there.
- 2026-12-29, shubhamjamliya: Global: Modules Toggle and Notifications are under **Settings**; the **Setup** heading is gone.

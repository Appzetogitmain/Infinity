# Web panels

**Status:** In progress

## Done

- Admin panel: login, dashboard, categories and module pages
- Food admin pages connected to the API, except those marked "Screen only"
- Taxi section in the admin panel, connected to the API, except the pages marked "Screen only" (bulk uploads, deletion requests, required documents, driver duty report, push notifications and legal pages)
- Grocery admin page layouts, not connected to a backend. The other 9 modules show "Coming soon".
- Developer panel: login, system health, module switches and keys

## In progress

- Nothing

## Next

- Vendor panel, which is only a first page now

## Blocked

- The vendor panel needs partner login in core

## Log

- 2026-12-24, ajaypanchal761: moved the admin module switcher from the sidebar to a dropdown in the header, on every screen size. Short module names are in `moduleNames` in `src/admin/menu.ts`, which replaces `moduleTabs`.
- 2026-12-24, Aman: added the Taxi section. Admins approve drivers for each service, set all fares and answer withdrawals there. Shared admin parts are in `src/admin/kit.tsx`.
- 2026-12-24, shubhamjamliya: connected the Food admin pages.
- 2026-12-23, Ankit: created this file from the state of the code.

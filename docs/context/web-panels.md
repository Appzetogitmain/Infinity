# Web panels

**Status:** In progress

## Done

- Admin panel: login, dashboard, categories and module pages
- Food and Grocery admin pages connected to the API, except "Application Support Deposit" in Food. The other 10 modules show "Coming soon".
- Shared parts for admin pages: `src/admin/look.tsx` (toolbar, table, tabs, switches, windows, photo field), `src/admin/metrics.tsx` (coloured boxes of a dashboard) and `src/admin/exports.ts` (print and CSV)
- Developer panel: login, system health, module switches and keys

## In progress

- Nothing

## Next

- Vendor panel, which is only a first page now

## Blocked

- The vendor panel needs partner login in core

## Log

- 2026-12-24, shubhamjamliya: all Food and Grocery admin pages share one look, from the shared parts above; use them for other modules too. Loading is now a blue spinner with "Loading...", and a small "Updating..." badge while a filter changes. `useLoad` ignores an answer that arrives after a newer request and returns `isUpdating`. The filters of a dashboard stand beside its first heading (`filters` of `MetricGrid`), without a row of their own.
- 2026-12-24, shubhamjamliya: connected the Food admin pages.
- 2026-12-23, Ankit: created this file from the state of the code.

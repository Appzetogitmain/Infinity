# M12: tests that are still open

State of 2026-12-29. Correct a row when you have tried it: result, date, name.

## Run

| What | Where | Pass | Fail | Skipped |
|---|---|---|---|---|
| Backend unit tests, all modules | PC, no database | 1102 | 0 | 0 |
| Of these, Laundry (rules and scenarios) | PC, in-memory database | 57 | 0 | 0 |
| Customer app, all | PC, Node with `--experimental-strip-types` | 133 | 0 | 0 |
| Vendor app, all | PC | 98 | 0 | 0 |
| Captain app, all | PC | 71 | 0 | 0 |
| Types and lint of all projects, builds of backend and panels | PC | pass | | |

All four panels were also clicked through in a browser on a PC, with the real API and an in-memory database.

## Pending

| What | Needs | How |
|---|---|---|
| The same scenarios on PostgreSQL | GitHub, on a pull request | `laundry.int.test.ts` runs by itself. Never run `npm test` in `backend` on a PC |
| Migration `20270107090000_laundry` | A backup and someone of the server team | [DATABASE.md](../DATABASE.md) |
| Online payment and refund | Razorpay test keys | Pay after approval; pay an old price after a new one was sent; close the app while paying |
| Notifications | A new build of the three apps | New order, final price, captain request, two hours without an answer |
| Whole order on Android | Three phones, the test numbers | Order LND10245 of the guide, page 4 |
| Camera: photos and the label scanner | Android phone | Inspection, complaint, "Scan the bags in" |
| Location and way of a captain | Android phone outside | Pickup and return |
| Phone offline during a handover | Android phone | Flight mode after typing the code, then again: one handover |
| iPhone | Mac | Nothing was tried |
| Many shops and orders | A test server | Shop list, admin orders, the job every minute |
| Printer and scale | Not built | |

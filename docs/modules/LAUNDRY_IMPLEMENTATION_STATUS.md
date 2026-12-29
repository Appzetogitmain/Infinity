# M12: what of the Laundry guide is built

State of 2026-12-29 on `feature/M12-laundry`. The source is the operating guide "Laundry & Lifestyle, SOW 20, V1.0" (29 pages). [What is still to be tried](LAUNDRY_PENDING_TESTS.md) is a separate list.

| Word | Meaning |
|---|---|
| Tested | An automated test covers it |
| Built | It is in the code, and was seen in a browser or not at all; no automated test covers it |
| Partial | A part is missing, named in the row |
| Missing | Not built |

"Tested" means tests with an in-memory stand-in for PostgreSQL, not a phone and not real money.

## Phases of the guide

| Phase | Part | State |
|---|---|---|
| 0 | Module id `laundry`; login, payments, wallet, captains, notifications, audit log and sign-up of the core are reused | Built |
| 1 | Shop set-up with all 16 services, drafts, branches, approval for each service, tabs that follow from the services | Tested |
| 2 | Price by weight, bag, piece, pair, area, seat, panel, hour, package or quote; minimums, wishes, express, coupons | Tested |
| 2 | A rounding rule that a shop can choose | Missing: amounts are rounded to the paisa |
| 3 | Shop list, filters, quick pickup with matching, mixed cart, capacity, one order for a double tap, last window to one customer | Tested |
| 3 | A window held for five minutes during checkout | Partial: it is taken when the order is placed, in one step. If it is gone by then, the customer sees that and chooses another |
| 3 | New time, new pickup or return address after booking | Tested |
| 4 | Two journeys, captain offers, own riders, codes, bag labels, cash, failed return, new attempt | Tested |
| 4 | Photo proof in the Captain app; live map for the customer | Partial: no photo step; the position opens in Google Maps |
| 5 | Weighing, tags, condition, photos, versions of the final price, correction, refusal | Tested |
| 6 | Work board, stages, quality check, doing it again, packing list, racks, delivery in two parts | Tested |
| 6 | Money or keys found in clothes | Tested |
| 6 | Machines and equipment | Missing |
| 7 | Plans, allowances, extra weight, repeating pickups, pause, skip, cancel, sale at the counter | Tested |
| 7 | Top-up or upgrade of a running plan | Partial: a new plan can be bought at any time; extra weight is charged at the rate of the plan |
| 8 | Staff roles, counter orders, receipts, money the shop took itself | Tested |
| 8 | Printed receipts and labels, scales | Missing: receipts are shared as text, labels are written by hand |
| 9 | Home visits with start code, tailoring, fittings, shared measurements, spending limit, no two visits at once for one person | Tested in part: visits, measurements, overlaps |
| 10 | Admin: dashboard, orders, journeys, complaints, shops, subscribers, payouts, captain earnings, coupons, reviews, settings | Tested (API); pages seen in a browser |
| 10 | Admins limited to a city; hand-in of captain cash with a reference | Missing |
| 11 | Complaints with a copy of the records, free repeat, refund, compensation, one second look | Tested |
| 11 | Stopping an order after the work has started | Partial: the customer is asked to call; there is no own step for a partly finished order |
| 12 | Job every minute: unanswered orders, reminders, captains, plans, completing orders | Tested |
| 12 | Automatic remedy for a missed express promise | Missing: the business has to say what customers get. An admin can refund through a complaint |

## The release scenarios

A to E of page 29 are tests in `backend/src/modules/laundry/tests/scenarios.ts`. They check the numbers of the guide, such as Rs 775.60 for LND10245.

| Scenario | Result |
|---|---|
| A Two riders | Pass |
| B Reject and return | Pass |
| C Split and recover | Pass |
| D Walk-in and home | Pass |
| E Reliability and access | Pass |

## To be decided by the business

- Fees and commissions. The captain's pay follows Global > Captain Commission once that is saved. The other sample values of the guide are used until an admin saves Settings.
- How long photos, measurements and addresses are kept.
- What a customer gets when express is late.
- Whether captains get the extra for a big order (Global > Captain Commission) for laundry too. Now they do not: an order has two journeys.
- Whether pay and cash of laundry should be part of the captain's balance. Now they are not, as for Food and Grocery.

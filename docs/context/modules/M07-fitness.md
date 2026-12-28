# M07: Fitness & Sports

Owner: Dev 4 · Folder: `fitness` · [Spec](../../modules/M07-fitness.md)

**Status:** In progress. Releases 1 and 2 are on `main`; release 3 comes with the pull request of `feature/M07-fitness`. Their tables and sample data are in `infinity_dev`. Not deployed.

## Done

- Tables in `infinity_dev`, with 10 sample venues in Indore (one waits for approval after an onboarding test). Their names end in "(Sample)" and the Vendor test phone owns them. "Infinity Fitness Club (Sample)" offers all 16 services. `node scripts/with-db.mjs tsx src/modules/fitness/seed.ts` in `backend` adds classes for the next two weeks. Remove or hide them before real customers use Fitness

## In progress

- Releases 1 to 3, after the brief "Fitness & Sports" of 2026-12-28: [what is built](../../modules/M07-fitness.md#what-is-built)
- Checked: types, lint and unit tests of all projects. 71 checks of the real API on `infinity_dev` with the test phones: sales at the desk, credits, moving and cancelling, requests, batches, coupons, roles, switching a service off, progress. The apps and `/vendor` were seen in a browser with real answers, the admin pages with copies of them. **Not tried:** a payment online, a phone, an entry code or the jobs that run every minute (no Redis on that PC), and `tests/fitness.int.test.ts`, which GitHub runs

## Next

- **Merge release 3 soon.** `infinity_dev` has `20261229090000_fitness_closures` and `20261230090000_fitness_services`, which `main` gets only with it
- Let GitHub run `tests/fitness.int.test.ts` on the pull request: the first run on a database of its own, with Redis
- Notifications need the Firebase file of the Customer app and the service account in the developer panel ([customer app](../customer-app.md))
- Not built from the brief: progress photos, hiring equipment, banners that vendors plan, moderation of reviews, admins limited to a city, holds and refund times that an admin can set, settlement states, one calendar for a coach who works at two businesses, check-out, moving to a time with another price. `/vendor` on the web has no packages, batches, desk sales, staff or clients: those are in the Vendor app

## Blocked

- The PM must approve the status flows (new: `requested`) and the rules for refunds
- The PM must confirm who owns progress data ([open question](../../modules/OPEN_QUESTIONS.md)); it is built as the brief says
- Online payment needs the Razorpay keys, and the waitlist, holds and reminders need the worker with Redis ([core](../core.md))

## Log

- 2026-12-28, ratneshranve: the database tests of Fitness switch the request limit off, as those of Mobility do. They ask more than 120 times in a minute, so GitHub would have refused some.
- 2026-12-28, ratneshranve: release 3 on top of release 2: all 16 services with onboarding (Select All) and a dashboard that follows from them, approval and commission for each service, packages, batches, trials, home visits, requests, moving a booking, coupons, desk sales, staff roles, client progress, reports and receipts. Applied `20261230090000_fitness_services` to `infinity_dev` (17 new tables, and the services of the venues that were there); ratneshranve reports that Ankit approved it. No backup was made. **From now on a venue sells only services that are on and approved**, so a new one must choose them. Then ran `seed.ts`; the test customer and vendor have a few sample sales. Pictures of the new activities are from Unsplash.
- 2026-12-28, ratneshranve: applied `20261229090000_fitness_closures` to `infinity_dev` with `db:deploy`; ratneshranve reports that Ankit approved it. No backup was made for it, and it is not on `main` yet. Its table is now called `fitness_venue_closures`, because `20261229090000_fitness_release_2`, applied there earlier the same day, already has a `fitness_closures` for courts and trainers. It only added 5 columns and 1 table.
- 2026-12-28, ratneshranve: closed days (`fitness_venue_closures`), free cancellation after a change of trainer, ending a membership by the partner, reminders 2 hours before a class and 7 and 1 days before a membership ends, notifications on the customer's phone, a QR code with a scanner in the Vendor app, photo upload, and the web panel for owners at `/vendor`. ratneshranve reports that Ankit approved the tables. **The migration `20261229090000_fitness_closures` (only adds) was not applied yet; see the entry above.** Seen in a browser with made-up answers; the Android code of both apps compiles. Not tried: a phone, a real scan, a real notification, the new database tests.
- 2026-12-27, ratneshranve: Vendor app: the timetable opens 12 weeks back and 23 weeks ahead (it stopped after 14 days, so repeated classes could not be opened or cancelled), a page "Day passes" with "Let in", "Did not come" in the list of a class once entry is closed, and memberships by plan on Earnings. "Ending in 7 days" on Home now counts the same as Members. More places in a class are offered to the waitlist at once. No new tables. Unit tests pass; new database tests wait for GitHub. The new pages were not looked at on a screen.
- 2026-12-26, ratneshranve: new Classes page in the Customer app after a design from ratneshranve: month, days, calendar, search, filter, sort, and cards with a photo that show what is already booked. Each activity now has a third picture, `photo`, which an admin can change; `seed.ts` fills missing ones. Yoga, Zumba and CrossFit are cut from that design, the others are from Unsplash.
- 2026-12-26, ratneshranve: release 2 on `feature/M07-fitness-release-2`: trainers, courts, swimming, sports coaching, online classes, weekly booking and upgrades. New tables only; the migration is **not applied**. Unit tests, types, lint and builds pass; most screens were seen in a browser with made-up answers. The database tests wait for GitHub.
- 2026-12-26, ratneshranve: new first page of Fitness in the Customer app after a design from ratneshranve, in teal and lime in place of violet: next booking, activities, places as cards, filter, map and hearts (kept on the phone only). The activities come from the server (`GET /fitness/activities`) and an admin changes their names, pictures and order on "Activities & Pictures". They are one row of `app_settings` (`FITNESS_ACTIVITIES`), so there is no new table; the row is in `infinity_dev`. **Each server keeps its own picture files: run `seed.ts` once on the live server after the deploy**, or the tiles there stay grey. The pictures in `images` were cut from that design, which looks computer-made; Aerobics is from Unsplash. Confirm that we may use them before the launch.
- 2026-12-26, ratneshranve: applied `20261228090000_fitness` to `infinity_dev` with `db:deploy`, before the merge to `main` and without a backup of its own; ratneshranve reports that Ankit approved the tables. It only added 8 empty tables. Then added the sample gyms, plans and classes. No bookings or payments were made up.
- 2026-12-26, ratneshranve: wrote release 1 in all four projects. New tables only, in `fitness.prisma`, with two relation lines in `core.prisma` and one job in `src/jobs`. Booking and membership logic is in the module, because `core/booking` and `core/subscriptions` are empty: Beauty and Healthcare will need the same, so the head may want to move it. The migration was applied later the same day.
- 2026-12-23, Ankit: created this file from the state of the code.

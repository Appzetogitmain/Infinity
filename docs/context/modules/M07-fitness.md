# M07: Fitness & Sports

Owner: Dev 4 · Folder: `fitness` · [Spec](../../modules/M07-fitness.md)

**Status:** In progress. Release 1 is on `feature/M07-fitness`. Its tables and sample data are in `infinity_dev`; the code is not deployed.

## Done

- Tables in `infinity_dev`, with 6 sample gyms in Indore. Their names end in "(Sample)" and the Vendor test phone owns them. `node scripts/with-db.mjs tsx src/modules/fitness/seed.ts` in `backend` adds classes for the next two weeks. Remove or hide them before real customers use Fitness

## In progress

- Release 1: gyms and studios, memberships, day passes and group classes with a waitlist. API, Vendor app, Customer app and admin pages. How it works: [the spec](../../modules/M07-fitness.md#what-is-built).
- Checked: types, lint, unit tests and builds of all four projects. Most screens were seen in a browser with made-up answers. Reading gyms and classes was tried on `infinity_dev`. Not tried: booking on a real database, a real payment, a phone.

## Next

- **Merge to `main` soon.** The tables are already in `infinity_dev`, and other PCs do not have the migration file until then. Deploy after that
- Let GitHub run `tests/fitness.int.test.ts`, the first run on a real database
- Apply `20261229090000_fitness_closures` before this code runs anywhere
- Notifications need the Firebase file of the Customer app and the service account in the developer panel ([customer app](../customer-app.md))
- Online yoga, entry without internet, upgrading a plan, choosing a machine in Pilates, penalties for missed classes, one plan for several branches

## Blocked

- The PM must approve the two status flows and the rules for refunds
- 1 [open question](../../modules/OPEN_QUESTIONS.md), about progress data. It stops only release 3
- Online payment needs the Razorpay keys, and the waitlist needs the worker with Redis ([core](../core.md))

## Log

- 2026-12-28, ratneshranve: closed days (`fitness_closures`), free cancellation after a change of trainer, ending a membership by the partner, reminders 2 hours before a class and 7 and 1 days before a membership ends, notifications on the customer's phone, a QR code with a scanner in the Vendor app, photo upload, and the web panel for owners at `/vendor`. ratneshranve reports that Ankit approved the tables. **The migration `20261229090000_fitness_closures` (only adds) is not applied yet, and this backend fails on `infinity_dev` until it is.** Seen in a browser with made-up answers; the Android code of both apps compiles. Not tried: a phone, a real scan, a real notification, the new database tests.
- 2026-12-27, ratneshranve: Vendor app: the timetable opens 12 weeks back and 23 weeks ahead (it stopped after 14 days, so repeated classes could not be opened or cancelled), a page "Day passes" with "Let in", "Did not come" in the list of a class once entry is closed, and memberships by plan on Earnings. "Ending in 7 days" on Home now counts the same as Members. More places in a class are offered to the waitlist at once. No new tables. Unit tests pass; new database tests wait for GitHub. The new pages were not looked at on a screen.
- 2026-12-26, ratneshranve: new Classes page in the Customer app after a design from ratneshranve: month, days, calendar, search, filter, sort, and cards with a photo that show what is already booked. Each activity now has a third picture, `photo`, which an admin can change; `seed.ts` fills missing ones. Yoga, Zumba and CrossFit are cut from that design, the others are from Unsplash.
- 2026-12-26, ratneshranve: new first page of Fitness in the Customer app after a design from ratneshranve, in teal and lime in place of violet: next booking, activities, places as cards, filter, map and hearts (kept on the phone only). The activities come from the server (`GET /fitness/activities`) and an admin changes their names, pictures and order on "Activities & Pictures". They are one row of `app_settings` (`FITNESS_ACTIVITIES`), so there is no new table; the row is in `infinity_dev`. **Each server keeps its own picture files: run `seed.ts` once on the live server after the deploy**, or the tiles there stay grey. The pictures in `images` were cut from that design, which looks computer-made; Aerobics is from Unsplash. Confirm that we may use them before the launch.
- 2026-12-26, ratneshranve: applied `20261228090000_fitness` to `infinity_dev` with `db:deploy`, before the merge to `main` and without a backup of its own; ratneshranve reports that Ankit approved the tables. It only added 8 empty tables. Then added the sample gyms, plans and classes. No bookings or payments were made up.
- 2026-12-26, ratneshranve: wrote release 1 in all four projects. New tables only, in `fitness.prisma`, with two relation lines in `core.prisma` and one job in `src/jobs`. Booking and membership logic is in the module, because `core/booking` and `core/subscriptions` are empty: Beauty and Healthcare will need the same, so the head may want to move it. The migration was applied later the same day.
- 2026-12-23, Ankit: created this file from the state of the code.

# Deployment and databases

Read [Database rules](../DATABASE.md) before any database work.

**Status:** In progress

## Done

- Docker setup for the server
- Panels and API on one domain
- Shared development database with an automatic tunnel. For now the live site uses it too (`deploy/docker-compose.one-db.yml`)
- Mobile apps point to the live API
- The live server follows `main`, and uploaded files are kept in a Docker volume
- Photos of the development database have a shared folder on the server. `npm run files:sync` in `backend/` copies them both ways

## In progress

- Nothing

## Next

- Give the live site its own database again before real customers use it: remove `docker-compose.one-db.yml` from `COMPOSE_FILE`
- Get approval for [decision 0002](../decisions/0002-docker-deployment.md), which is still marked as proposed

## Blocked

- Nothing

## Log

- 2026-12-28, shubhamjamliya: copied two sound files (the website sound and the order sound "gingle bell") into the live file volume (`/storage/public/sounds`) and checked them against the originals. They had been added from a PC, so the live site named them but did not have the files. Add sounds from the live developer panel. No file was replaced, and nothing was deployed.
- 2026-12-28, shubhamjamliya: applied `20270103090000_beauty_delivery` to `infinity_dev`, which the live site uses (seven new columns and an index on `beauty_sales`, which was empty). Before it, all 239 tables were copied to files on Shubham's PC and counted; `backup.sh` was not run, because that PC has no login on the server. Nothing was deployed. The database also has five `home_services` migrations that are not on `main`: whoever made them should push them.
- 2026-12-28, shubhamjamliya: **the injected code is back in one branch.** Commit `33ae62d`, force-pushed to `feature/M11-beauty`, has the `init` files, `node init &&` in `package.json`, `design/splash/utils` and a `.gitignore` without `.env`. Do not check out or run it. `main` is clean, and has all the real work of that branch.
- 2026-12-28, ajaypanchal761: applied `20261231100000_food_dining_bill_items` to `infinity_dev`: one new column, `bill_items`, in `food_table_bookings`, empty for old bookings. All tables were copied to Ajay's PC first. Nothing was deployed.
- 2026-12-28, ajaypanchal761: applied `20261229110000_food_dining_requests` to `infinity_dev`: three new columns in the empty table `food_dining`. All tables were copied to Ajay's PC first. Nothing was deployed.
- 2026-12-28, ajaypanchal761: applied the migration `20261229100000_food_dining` to `infinity_dev`, which the live site uses: two new tables (`food_dining`, `food_table_bookings`), nothing existing changed. It was applied before the code was on `main`. Before it, all tables were copied to a private folder on Ajay's PC; `backup.sh` was not run. The database also has `20261229090000_fitness_closures` and `20261230090000_fitness_services`, which are not on `main`: whoever made them should push them. Nothing was deployed.
- 2026-12-28, Aman: added Pet Care demo data for Indore to `infinity_dev`, which the live site uses, with `backend/src/scripts/seed-pet-care.ts`. Rows were only added, to Pet Care tables that had no partners, products or settings. `backup.sh` was not run. Nothing was deployed.
- 2026-12-28, Aman: removed injected code from `main` again. Commit `417b4dc` force-replaced the clean `ff16614` at about 16:42 IST, with the same title and author name. It put back the `init` files with their `node init &&` in `package.json`, hidden code at the end of `apps/customer-app/web/vite.config.mjs` and `design/splash/utils`, and took `.env` out of `.gitignore`. The files are again exactly those of `ff16614`. **Do not check out, run or deploy** `417b4dc`, or these branches on GitHub, which have the same code: `feature/M07-fitness`, `feature/M08-pet-care-notifications`, `feature/M08-pet-care-packs` and `feature/M11-beauty`. Whoever ran one of them scans the PC and changes their passwords and keys. `main` is not protected against force-pushes yet. Nothing was deployed.
- 2026-12-28, Ankit: Rituraj, Ratnesh and Aman may now deploy, change the server, change data and run migrations without asking each time, like Ajay and Shubham. Together they are the server team. Resets, passwords, containers and restores still need Ankit. See [Database rules](../DATABASE.md).
- 2026-12-28, Ankit: deployed `744dd8b` to the live server, after a backup, and moved its copy of the code to `84d5609`, which changes no server code. Applied `20261230090000_pet_stays` and `20261231090000_pet_daycare`; `20261228090000_partner_signup` was already there. `20261229090000_fitness_closures` is in the database but not on `main`: whoever made it should push it.
- 2026-12-28, Ankit: the live site moved to `infinitysuperapp.com`, with its own HTTPS certificate. The earlier domain, with the spelling mistake, is off: it has no DNS records and the server no longer answers for it. The three apps now name the new domain. **Apps built before this cannot reach the server: install new APKs.** Any key limited to the earlier domain, such as a Google Maps browser key, and Firebase's allowed domains need the new one.
- 2026-12-28, Ankit: deployed `334ae5c` to the live server, after a backup. The server was on `0315d96` and never had a commit with the injected code. Five migrations ran on `infinity_dev`: `20261227100000_beauty`, `20261228100000_beauty_rooms`, `20261229090000_fitness_release_2`, `20261229090000_pet_care` and `20261229100000_beauty_release_2`. `20261228090000_fitness` was already applied. `20261228090000_partner_signup` was already applied too, and its code reached `main` later that day.
- 2026-12-28, Ankit: merged every open branch into `main`: Fitness, Beauty release 2 and the bike ride fixes. The injected code of four of those branches was left out. **Do not check out or run the old commits of** `docs/M01-deploy-and-payment-notes`, `feature/M07-fitness`, `feature/M07-fitness-release-2` and `fix/M01-bike-ride-flow`: start new work from `main`. Nothing was deployed, and no migration was run.
- 2026-12-28, rituRajsinghchouhan: removed injected code from `main`: the `init` files in backend, frontend and the three apps with their `node init &&` in `package.json`, hidden code at the end of `apps/customer-app/web/vite.config.mjs`, and `design/splash/utils`. It came in with merge `72046d2`, which also took `.env` out of `.gitignore`. **Do not run or deploy a version that has an `init` file.** The branches `docs/M01-deploy-and-payment-notes`, `feature/M07-fitness`, `feature/M07-fitness-release-2` and `fix/M01-bike-ride-flow` still have it. Whoever ran one of them scans the PC and changes the keys.
- 2026-12-26, shubhamjamliya: applied the migration `20261228090000_partner_signup` to `infinity_dev`, which the live site uses (four new tables, nothing existing changed). `backup.sh` was not run: Shubham said there is no important data yet. Nothing was deployed.
- 2026-12-26, Aman: deployed `0315d96` to the live server with Ankit's permission, after a backup and with no new migrations. The server was on `f5fc71c` before, a deploy that is not in this log. New on the live site: bike drivers on the customer's map, and the new Grocery screens and online payment for groceries. The website, the panels and the API answer; bike drivers on the map and a grocery payment were not tried live.
- 2026-12-25, Ankit: deployed `f5fc71c` to the live server, after a backup. It applied `20261227090000_push_devices` to `infinity_dev`, which adds one table.
- 2026-12-25, ajaypanchal761: the development database answers faster on our PCs. The tunnel of `npm run dev` now sends small packets at once (one query 33 ms instead of 106 ms, ten at once 334 ms instead of 1467 ms, measured one after the other), and the API keeps a database connection for 5 minutes instead of 10 seconds (`backend/src/config/database.ts`). Stop and start `npm run dev` once to get it. The 5 minutes also reach the live site with the next deploy. Each running backend can hold 10 connections and the database allows 100; 25 were open. The API also keeps a request open for every customer who looks at Food, so after the next deploy a restart can take up to 10 seconds. Nothing was deployed.
- 2026-12-25, ajaypanchal761: deleted Food data from `infinity_dev`, so from the live site too, because a new Food design comes: 14 restaurants with their 45 dishes and 26 variants, and 5 categories. One more restaurant was deleted in the admin panel the same morning. Two restaurants with 10 dishes and 2 categories stay, because they have orders. The rows were first saved to files on Ajay's PC and compared with the tables; `backup.sh` was not run. Nothing was deployed.
- 2026-12-25, Ankit: deployed `cd2e681` to the live server, after a backup and with no new migrations. The switch for Default OTP was not changed.
- 2026-12-25, Ankit: deployed `463c574` to the live server, after a backup. `20261226109000_grocery_riders` was already applied, so no migration ran. **Correction: Default OTP is on again.** It was switched on in the developer panel at 12:40 IST, after the deploy of `5a154c8`, so every phone logs in on the live site with the fixed code. Switch it off before real users.
- 2026-12-25, Ankit: saved the Google Maps server key (`GOOGLE_MAPS_SERVER_API_KEY`) in the encrypted settings of `infinity_dev`, which the live site uses. The app reads it only from there, not from `deploy/.env`, so no restart is needed. Finding an address works. Google refuses the Routes API for this key, so road distances stay estimated until it is allowed in Google Cloud.
- 2026-12-25, Ankit: deployed `5a154c8` to the live server, after a backup and with no new migrations. **Default OTP is now off** in `infinity_dev`, by Ankit's decision: while it is on, anyone can open any customer, partner or driver account on the live site. Only the number under Test phones in the developer panel logs in without an SMS; everyone else needs the SMS keys first.
- 2026-12-25, shubhamjamliya: applied the migration `20261226109000_grocery_riders` to `infinity_dev` (two new columns and an index on `grocery_orders`, which had no rows). A copy of that table and of the migration history was saved on the developer's PC, outside the repository; `backup.sh` was not run on the server. Nothing was deployed.
- 2026-12-25, Ankit: Ajay and Shubham may now deploy, change the server, change data and run migrations without asking each time. Resets, passwords, containers and restores still need Ankit. See [Database rules](../DATABASE.md).
- 2026-12-24, Ankit: `main` has the new Driver app look and the Food and Grocery admin work, ready to deploy. `docker-compose.one-db.yml` now also passes `TEST_PHONES`, which is optional.
- 2026-12-24, shubhamjamliya: copied the 127 sample Food and Grocery photos into the live file volume (`/storage/public`) and checked them against the originals. Nothing was deployed.
- 2026-12-24, ajaypanchal761: added `npm run files:sync` (`backend/scripts/sync-files.mjs`) and the server folder for development photos, apart from the live file volume. The folder is still empty: the photos the development database names are on the PC they were added on, so run it there once. It is not backed up. Nothing was deployed and the live database was not touched.

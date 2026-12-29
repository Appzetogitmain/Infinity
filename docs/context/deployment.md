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

- 2026-12-29, ratneshranve: added three sample Laundry shops (3 shops, 17 services, 36 prices, 3 plans) to `infinity_dev`, where Laundry had no rows before, and uploaded their three photos to the live server through the Vendor API. Nothing was changed or replaced; `backup.sh` was not run, because only new rows were added.
- 2026-12-29, Ankit: merged Home Service, Laundry, Warehousing and B2B into `main`. Four migrations wait for the next deploy: `20270107090000_b2b`, `20270107090000_laundry`, `20270107090000_warehousing` and `20270108090000_warehousing_release_2`. They only add tables. Take a backup first, and put the server live before the new apps.
- 2026-12-29, ratneshranve: the migration `20270107090000_laundry` (26 new tables, nothing existing changes) is on `feature/M12-laundry` and **not applied**. Make a backup and apply it before a server or an app with Laundry is released.
- 2026-12-29, pet care testing: why the development database feels slow. The database itself is fast (32 MB, 99% from memory). Each question travels to the server and back in about 35 ms, and a page asks 5 to 24 of them. `npm run dev` now uses three SSH connections instead of one, so five questions at once take about 38 ms each instead of 105, and a dead line is noticed after about 15 seconds. Stop and start `npm run dev` to get it. Stalls of several seconds came from the internet line of the PC: other websites stalled too.
- 2026-12-29, Ankit: deployed `7663ebb` (Fitness: one approval for gym partners, switches for services) to the live server, after a backup. No migrations.
- 2026-12-29, harsh: changed the pictures of 74 Home Service rows in `infinity_dev` (6 categories, 15 groups, 52 services, one page text) to 54 new files in the live file volume. All rows were saved on this PC first; `backup.sh` was not run. No file was replaced and nothing was deployed.
- 2026-12-29, harsh: replaced the Doormeets banners of Home Service in `infinity_dev`: one row in `home_service_banners`, two in `home_service_settings` and one in `home_service_items`, only picture paths. Their old content was saved on this PC first; `backup.sh` was not run. Seven new files are in the live file volume, none was replaced. Nothing was deployed.
- 2026-12-29, harsh: copied 253 Home Service files (252 pictures and one video, 99 MB) into the live file volume (`/storage/public/home-services`) and checked them against the originals. Only files the database names were copied. **142 more that it names show the Doormeets logo and were left out**, so those places have no picture on the live site until they get a new one. No file was replaced, the database was not changed and nothing was deployed.
- 2026-12-29, Ankit: Harsh may now deploy, change the server, change data and run migrations without asking each time, as part of the server team. First job: copy the Home Service pictures to the live file volume (`/storage/public/home-services`), because the live site has none of them. `files:sync` alone does not do that: it fills the folder for development photos. Resets, passwords, containers and restores still need Ankit. See [Database rules](../DATABASE.md).
- 2026-12-29, Ankit: deployed `e653f89` to the live server, after a backup. No migrations were pending: the nine new ones were already applied, with the same files. The code of every migration in `infinity_dev` is on `main` now. The server has the infected commits `417b4dc` and `9401313` in its Git storage, because a fetch also brings branches and history. They were never checked out or built there. On the server use `git fetch origin main`, not every branch.
- 2026-12-29, Ankit: merged `feature/M04-home-services` into `main`. Its five migrations and those of Food dining and Beauty delivery only add tables and columns, and their notes say they are already applied to `infinity_dev`. **On GitHub these branches still have the injected code, do not check them out or run them:** `feature/M07-fitness`, `feature/M08-pet-care-look`, `feature/M08-pet-care-notifications`, `feature/M08-pet-care-packs`, `feature/M11-beauty` and `fix/remove-injected-code`. All their real work is in `main`.
- 2026-12-28, shubhamjamliya: copied two sound files (the website sound and the order sound "gingle bell") into the live file volume (`/storage/public/sounds`) and checked them against the originals. They had been added from a PC, so the live site named them but did not have the files. Add sounds from the live developer panel. No file was replaced, and nothing was deployed.
- 2026-12-28, harsh: migration `20270106090000_home_services_admin` (12 new tables, new columns only in `home_service_*`) is applied to `infinity_dev`. Before it only the tables of this module were copied, to a developer PC; no backup was made on the server.
- 2026-12-28, harsh: migration `20270105090000_home_services_partners` (only adds columns and one table) is applied to `infinity_dev`, on `feature/M04-home-services`. It was applied after the backup of that morning; no newer backup was made.
- 2026-12-28, harsh: applied `20270104090000_home_services_referrals` (two new tables) with `prisma db execute` and `migrate resolve`; same backup as before. A test run left two bookings, one support ticket, a reward of Rs 4.45 and an inactive coupon and professional on the test customer in `infinity_dev`. Nothing was deployed.
- 2026-12-28, shubhamjamliya: applied `20270103090000_beauty_delivery` to `infinity_dev`, which the live site uses (seven new columns and an index on `beauty_sales`, which was empty). Before it, all 239 tables were copied to files on Shubham's PC and counted; `backup.sh` was not run, because that PC has no login on the server. Nothing was deployed. The database also has five `home_services` migrations that are not on `main`: whoever made them should push them.
- 2026-12-28, shubhamjamliya: **the injected code is back in one branch.** Commit `33ae62d`, force-pushed to `feature/M11-beauty`, has the `init` files, `node init &&` in `package.json`, `design/splash/utils` and a `.gitignore` without `.env`. Do not check out or run it. `main` is clean, and has all the real work of that branch.
- 2026-12-28, ajaypanchal761: applied `20261231100000_food_dining_bill_items` to `infinity_dev`: one new column, `bill_items`, in `food_table_bookings`, empty for old bookings. All tables were copied to Ajay's PC first. Nothing was deployed.
- 2026-12-28, ajaypanchal761: applied `20261229110000_food_dining_requests` to `infinity_dev`: three new columns in the empty table `food_dining`. All tables were copied to Ajay's PC first. Nothing was deployed.
- 2026-12-28, ajaypanchal761: applied the migration `20261229100000_food_dining` to `infinity_dev`, which the live site uses: two new tables (`food_dining`, `food_table_bookings`), nothing existing changed. It was applied before the code was on `main`. Before it, all tables were copied to a private folder on Ajay's PC; `backup.sh` was not run. The database also has `20261229090000_fitness_closures` and `20261230090000_fitness_services`, which are not on `main`: whoever made them should push them. Nothing was deployed.
- 2026-12-28, Ankit: deployed `9c5b468` to the live server, after a backup. No migrations. The server never checked out or built `417b4dc`, the commit that brought the injected code back to `main` that afternoon: **never check out, build or run it.** Also in the database but not on `main`: `home_services_referrals`, `home_services_partners`, `home_services_admin` and `food_dining_bill_items`.
- 2026-12-28, Aman: added Pet Care demo data for Indore to `infinity_dev`, which the live site uses, with `backend/src/scripts/seed-pet-care.ts`. Rows were only added, to Pet Care tables that had no partners, products or settings. `backup.sh` was not run. Nothing was deployed.
- 2026-12-28, Aman: removed injected code from `main` again. Commit `417b4dc` force-replaced the clean `ff16614` at about 16:42 IST, with the same title and author name. It put back the `init` files with their `node init &&` in `package.json`, hidden code at the end of `apps/customer-app/web/vite.config.mjs` and `design/splash/utils`, and took `.env` out of `.gitignore`. The files are again exactly those of `ff16614`. **Do not check out, run or deploy** `417b4dc`, or these branches on GitHub, which have the same code: `feature/M07-fitness`, `feature/M08-pet-care-notifications`, `feature/M08-pet-care-packs` and `feature/M11-beauty`. Whoever ran one of them scans the PC and changes their passwords and keys. `main` is not protected against force-pushes yet. Nothing was deployed.
- 2026-12-28, Ankit: deployed `58db62d` to the live server, after a backup. Applied `20261231100000_captain_jobs` (one existing captain also got Food and Grocery jobs), `20270101090000_pet_packs` and `20270102090000_pet_care_rest`. In the database but not on `main`: `home_services`, `home_services_extras`, `food_dining` and `food_dining_requests`. Whoever made them should push them.
- 2026-12-28, Ankit: Rituraj, Ratnesh and Aman may now deploy, change the server, change data and run migrations without asking each time, like Ajay and Shubham. Together they are the server team. Resets, passwords, containers and restores still need Ankit. See [Database rules](../DATABASE.md).
- 2026-12-28, Ankit: deployed `744dd8b` to the live server, after a backup, and moved its copy of the code to `84d5609`, which changes no server code. Applied `20261230090000_pet_stays` and `20261231090000_pet_daycare`; `20261228090000_partner_signup` was already there. `20261229090000_fitness_closures` is in the database but not on `main`: whoever made it should push it.
- 2026-12-28, harsh: with Ankit's approval (as told by the developer), changed the domain in `DB_TUNNEL` of this PC's `.env`. Applied `20270103090000_home_services_extras` (adds columns and `home_service_coupons`) with `prisma db execute` and `migrate resolve`; no new backup was taken beyond the one of that morning. Imported the Doormeets home service catalogue and 187 pictures into `infinity_dev`, and switched the earlier samples off. Pending migrations of others were not run. Nothing was deployed.

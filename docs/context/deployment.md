# Deployment and databases

Read [Database rules](../DATABASE.md) before any database work.

**Status:** In progress

## Done

- Docker setup for the server
- Panels and API on one domain
- Shared development database with an automatic tunnel. For now the live site uses it too (`deploy/docker-compose.one-db.yml`)
- Mobile apps point to the live API
- The live server follows `main`, and uploaded files are kept in a Docker volume

## In progress

- Nothing

## Next

- Give the live site its own database again before real customers use it: remove `docker-compose.one-db.yml` from `COMPOSE_FILE`
- Get approval for [decision 0002](../decisions/0002-docker-deployment.md), which is still marked as proposed

## Blocked

- Nothing

## Log

- 2026-12-25, Ankit: saved the Google Maps server key (`GOOGLE_MAPS_SERVER_API_KEY`) in the encrypted settings of `infinity_dev`, which the live site uses. The app reads it only from there, not from `deploy/.env`, so no restart is needed. Finding an address works. Google refuses the Routes API for this key, so road distances stay estimated until it is allowed in Google Cloud.
- 2026-12-25, Ankit: deployed `5a154c8` to the live server, after a backup and with no new migrations. **Default OTP is now off** in `infinity_dev`, by Ankit's decision: while it is on, anyone can open any customer, partner or driver account on the live site. Only the number under Test phones in the developer panel logs in without an SMS; everyone else needs the SMS keys first.
- 2026-12-25, shubhamjamliya: applied the migration `20261226109000_grocery_riders` to `infinity_dev` (two new columns and an index on `grocery_orders`, which had no rows). A copy of that table and of the migration history was saved on the developer's PC, outside the repository; `backup.sh` was not run on the server. Nothing was deployed.
- 2026-12-25, Ankit: Ajay and Shubham may now deploy, change the server, change data and run migrations without asking each time. Resets, passwords, containers and restores still need Ankit. See [Database rules](../DATABASE.md).
- 2026-12-24, Ankit: `main` has the new Driver app look and the Food and Grocery admin work, ready to deploy. `docker-compose.one-db.yml` now also passes `TEST_PHONES`, which is optional.
- 2026-12-24, shubhamjamliya: copied the 127 sample Food and Grocery photos into the live file volume (`/storage/public`) and checked them against the originals. Nothing was deployed.
- 2026-12-24, Aman: phone login did not work on the live site, because it had no `ENCRYPTION_KEY` for `infinity_dev`. `docker-compose.one-db.yml` now takes it from `DEV_ENCRYPTION_KEY` in `deploy/.env`. **Before the next deploy**, add that line on the server with the key of the development database: deploys and backups stop without it. The keys saved in that database, such as SMS and Razorpay, then also work on the live site. Not deployed yet.
- 2026-12-24, Ankit: the live site now uses `infinity_dev`, and the old live database is switched off but kept. Data changed from any PC shows on the live site at once, so read [Database rules](../DATABASE.md) first. Added `20261224160000_mobility_and_payments` there. Its `20261225110000_food_withdrawals` is not on `main` yet: please push it. Saved keys and phone login are off on the live site. `backup.sh` now saves the uploaded files too.
- 2026-12-24, Ankit: the live API now gets a Docker volume `storage` for uploaded files. Not deployed yet and not tried with Docker.
- 2026-12-24, shubhamjamliya: before the next deploy, the API needs a folder that survives restarts for uploaded photos (`STORAGE_ROOT`, a Docker volume). Without it photos stored as `/files/public/…` do not show on the live site. Nothing was deployed.
- 2026-12-24, Ankit: deployed `f4a7e59` to the live server, with its 10 migrations. The API can write to the new file volume, which `backup.sh` does not cover yet. The server now follows `main` instead of the `deploy` branch. Ask Ankit before the next deploy.
- 2026-12-23, Ankit: created this file from the state of the code.

# Database rules

These apply to every developer and every AI assistant.

> **For now there is only one database: the live site uses `infinity_dev` too (since 2026-12-24).**
> What you add, change or delete from your PC shows on the live site and in the mobile apps at once. So:
>
> - Treat `infinity_dev` as live. Do not delete or bulk-change data without asking Ankit (the [server team](#who-may-change-the-server-and-the-data) may).
> - Everyone outside the server team asks Ankit before `npm run db:migrate` or `npm run db:deploy`. A change that the live code does not know can break the site. Only add tables and columns, and push the migration to `main` first.
> - The old live database `infinity` is switched off, not deleted. The rules below still apply to both.

## Who may change the server and the data

Rule from Ankit, 2026-12-25, with three more people since 2026-12-28 and Harsh since 2026-12-29: **the server team may do these without asking Ankit each time.** The server team is Ajay (`ajaypanchal761`), Shubham (`shubhamjamliya`), Rituraj (`rituRajsinghchouhan`), Ratnesh (`ratneshranve`), Aman (`Amankuril`, commits as `aman kuril`) and Harsh (`harshPandey0911`, commits as `harsh`). An AI assistant that works for one of them may do them when that person asks for it.

- Deploy, and change files and settings on our server for Infinity
- Add, change and delete data in the database, also many rows at once
- Run migrations with `npm run db:migrate` and `npm run db:deploy`

Before a deploy, a migration or a large data change, they make a backup (`deploy.sh` does it by itself; otherwise `./backup.sh`), tell the team, and write it in the log of [Deployment and databases](context/deployment.md). Only one person deploys at a time. The other live site on the server stays untouched.

Everyone else asks Ankit first. The list [Only with Ankit's permission](#only-with-ankits-permission) applies to the server team too.

## One database for everyone

Rule from Ankit, 2026-12-24: **do not create another database** for development or for testing the apps, on your PC or on the server. Everyone uses `infinity_dev`, the one `npm run dev` connects to by itself.

To test the apps, use these phones. On a developer's PC they log in with `123456`, no SMS is sent, and there is no limit on codes:

| App | Phone |
|---|---|
| Customer | 9999900001 |
| Driver | 9999900002 |
| Vendor | 9999900003 |

They are shared, so do not block or delete these accounts. The live server accepts test phones only when `TEST_PHONES` is set in `deploy/.env` there, which Ankit or the server team decide. Use other numbers for that, because these are public.

## The two databases on the server

There are two databases on our server. They have separate containers, networks and passwords.

| | Development | Live |
|---|---|---|
| Name | `infinity_dev` | `infinity` |
| Used by | `npm run dev` on every developer's PC | The live site and the mobile apps |
| Port on the server | 5434 | 5433 |
| Daily work | **Yes** | **Never** |

To connect, follow [Shared development database](DEV_DATABASE.md). Ask Aman for your personal access lines. Do not use another person's `.env`.

The mobile apps call the live API. While there is one database, data you add on your PC shows in them.

## Tables

The tables are described in `backend/prisma/schema/`: `core.prisma` for orders, staff, audit and settings, `accounts.prisma` for phone login and drivers, and one file for each module.

- The main modules and their subcategories are in the table `modules`. It was called `categories` before, and the code still calls it `Category`.
- `app_settings` holds the keys from the developer panel, encrypted. Do not edit it by hand.
- `otp_challenges` and `account_sessions` hold hashes, not codes or tokens.
- To look at the data, run `node scripts/with-db.mjs prisma studio` in `backend/`. Studio can also change data, so be careful.

## Allowed on the development database

- Read, add and change test data.
- `npm run db:seed` and `npm run admin:create`.
- `npm run db:migrate` and `npm run db:deploy`, one person at a time. Tell the team first.

## Only with Ankit's permission

This is for everyone, also the server team, because these actions can lose all data or lock everyone out. Ask first and wait for a clear yes. Permission covers that one action only.

- Change a password, user, database name or port. This includes `ALTER ROLE`, and `POSTGRES_PASSWORD` or `DEV_DB_PASSWORD` in `deploy/.env` on the server.
- Reset or empty it: `prisma migrate reset`, `prisma db push --force-reset`, `DROP` or `TRUNCATE`. If Prisma asks to reset, answer **no**.
- Recreate or remove a database container or volume. Never run `docker compose down -v`: it deletes both databases.
- Open a database port to the internet.
- Restore a backup over a database.
- Connect to the old live database `infinity`, or change its data or tables.

Everyone outside the server team also needs it to deploy, because `deploy.sh` runs migrations on the database of the live site, and to change anything on the server.

## Tests

`npm test` and `npm run test:integration` delete data. **Never run them on `infinity_dev`.** GitHub runs them for every push with its own temporary database, so do not create one on your PC. `npm run test:unit` needs no database and is always safe.

## If the connection fails

Do not change a password or anything on the server to fix it. Check the messages in [Shared development database](DEV_DATABASE.md), then ask Aman for new access lines.

## Passwords

This repository is public. Never put a password, access key, server login or real `.env` in Git, documents, issues, pull requests or screenshots.

# Database rules

These apply to every developer and every AI assistant.

> **For now there is only one database: the live site uses `infinity_dev` too (since 2026-12-24).**
> What you add, change or delete from your PC shows on the live site and in the mobile apps at once. So:
>
> - Treat `infinity_dev` as live. Do not delete or bulk-change data without asking Ankit.
> - Ask Ankit before `npm run db:migrate` or `npm run db:deploy`. A change that the live code does not know can break the site. Only add tables and columns, and push the migration to `main` first.
> - The old live database `infinity` is switched off, not deleted. The rules below still apply to both.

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

## Never without Ankit's permission

Ask first and wait for a clear yes. Permission covers that one action only.

**Either database**

- Change a password, user, database name or port. This includes `ALTER ROLE`, and `POSTGRES_PASSWORD` or `DEV_DB_PASSWORD` in `deploy/.env` on the server.
- Reset or empty it: `prisma migrate reset`, `prisma db push --force-reset`, `DROP` or `TRUNCATE`. If Prisma asks to reset, answer **no**.
- Recreate or remove a database container or volume. Never run `docker compose down -v`: it deletes both databases.
- Open a database port to the internet.

**Live database**

- Connect to it from a PC, or put it in `backend/.env`.
- Change its data or tables, or restore a backup.
- Deploy. `deploy.sh` runs migrations on the live database.

## Tests

`npm test` and `npm run test:integration` delete data. Run them only with a separate local database (see [Setup](SETUP.md)) or in CI. `npm run test:unit` needs no database and is always safe.

## If the connection fails

Do not change a password or anything on the server to fix it. Check the messages in [Shared development database](DEV_DATABASE.md), then ask Aman for new access lines.

## Passwords

This repository is public. Never put a password, access key, server login or real `.env` in Git, documents, issues, pull requests or screenshots.

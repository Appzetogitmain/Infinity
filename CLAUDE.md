# Infinity

Follow `docs/TEAM_RULES.md` and `docs/ARCHITECTURE.md`. Most important:

- Read the module's spec in `docs/modules/` first. Do not guess answers to its open questions.
- Work only in the module the developer names. Ask before changing `backend/src/core`, `backend/prisma`, `shared` or `tooling`.
- Modules never import each other.
- Start new modules from `backend/src/modules/_template`.
- Change order status only through `changeOrderStatus`. Store money as whole paise.
- Use `shared/web-ui` and `shared/mobile-ui` components instead of new colours or buttons.
- This repository is public: never commit secrets, passwords or customer data.
- Before finishing, run `npm run typecheck`, `npm run lint` and the tests in each project you changed. In `backend`, run `npm run test:unit`; never run `npm test` there: it deletes data, and GitHub runs it with its own database.

## Project context: required for every task

`docs/context/` is the team's shared progress record. Follow `docs/context/README.md`.

- **Before work:** get the latest code, then read the context file for the area you will change.
- **After work:** if you changed anything in the project, update that context file before you say the task is finished. Do this without being asked, and include it in the same commit as the code.
- Updating context files is always allowed, even when you work in only one module.
- Never write secrets, customer data or private client matters there.

## Database

Read `docs/DATABASE.md` before any database work. Use only the development database `infinity_dev`, which `npm run dev` connects to by itself. Never create a separate database, on a PC or on the server. Test the apps with the test phones in that file.

Ajay (`ajaypanchal761`), Shubham (`shubhamjamliya`), Rituraj (`rituRajsinghchouhan`), Ratnesh (`ratneshranve`), Aman (`Amankuril`, commits as `aman kuril`) and Harsh (`harshPandey0911`, commits as `harsh`) are the server team. They may deploy, change our server, change or delete data and run migrations without asking Ankit, after a backup. If you work for one of them, do these when that person asks for it. See `docs/DATABASE.md`.

Never do these without Ankit's clear permission, whoever you work for. If you are working with someone else, tell them to ask Ankit.

- Change the password, user, name or port of either database, or the database lines in a working `.env`.
- Reset, drop or empty either database. If Prisma asks to reset, answer no.
- Connect to or change the old live database `infinity`, or restore a backup over a database.
- For everyone outside the server team: deploy, or change anything on the server. Deploying runs migrations on the database of the live site.
- Recreate or remove a database container or volume.

If the connection fails, do not change passwords or the server. Tell the developer to ask Aman for new access lines. Never print passwords or keys, or write them in any file except `backend/.env`.

# Infinity

Follow `docs/TEAM_RULES.md` and `docs/ARCHITECTURE.md`. Most important:

- Read the module's spec in `docs/modules/` first. Do not guess answers to its open questions.
- Work only in the module the developer names. Ask before changing `backend/src/core`, `backend/prisma`, `shared` or `tooling`.
- Modules never import each other.
- Start new modules from `backend/src/modules/_template`.
- Change order status only through `changeOrderStatus`. Store money as whole paise.
- Use `shared/web-ui` and `shared/mobile-ui` components instead of new colours or buttons.
- This repository is public: never commit secrets, passwords or customer data.
- Before finishing, run `npm run typecheck`, `npm run lint` and the tests in each project you changed. In `backend`, run `npm run test:unit`; run `npm test` only with a separate local database, because it deletes data.

## Database

Read `docs/DATABASE.md` before any database work. Use only the development database `infinity_dev`, which `npm run dev` connects to by itself.

Never do these without Ankit's clear permission. If you are working with someone else, tell them to ask Ankit.

- Change the password, user, name or port of either database, or the database lines in a working `.env`.
- Reset, drop or empty either database. If Prisma asks to reset, answer no.
- Connect to or change the live database `infinity`, or deploy. Deploying runs migrations on it.
- Recreate or remove a database container or volume.

If the connection fails, do not change passwords or the server. Tell the developer to ask Aman for new access lines. Never print passwords or keys, or write them in any file except `backend/.env`.

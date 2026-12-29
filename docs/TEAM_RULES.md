# Team rules

1. **Stay in your module folders.** Changes to `backend/src/core`, `backend/prisma`, `shared` or `tooling` need the head's approval.
2. **A module never imports another module.** Shared behaviour goes through `core/`. Lint fails otherwise.
3. **Contract first.** Agree the request and response in `shared/contracts/<module>` before building the API or screens.
4. **Branches:** `main` (production) ← `develop` ← `feature/M02-F01-restaurant`. Use the feature ID from the brief. Never push directly to `main` or `develop`.
5. **Small pull requests.** One teammate reviews module code. The head reviews shared code.
6. **One database migration at a time.** Pull `develop`, run `npm run db:migrate`, and merge quickly. Never edit a merged migration.
7. **Money is whole paise** (Rs 499.50 = `49950`) and times are UTC. Every request that creates an order or payment carries an `Idempotency-Key`.
8. **No secrets in Git.** This repository is public. Do not add passwords or customer data to documents. The Play Store key files are shared in `signing/`, but their password never goes into Git. Access to medical, KYC and payment data must be audit-logged.
9. **Use the design system.** Colours, spacing and buttons come from `shared/`.
10. **Order status changes only through `changeOrderStatus`.** Never update `orders.status` directly.
11. **Protect the databases.** Use only the development database, `infinity_dev`, and never create another one. Ajay, Shubham, Rituraj, Ratnesh, Aman and Harsh (the server team) may deploy and change the server and the data. Everyone else asks Ankit first. Nobody resets a database or changes its password without Ankit's permission. See [Database rules](DATABASE.md).
12. **Keep the project context current.** Every change updates its file in [docs/context](context/README.md), in the same commit. Claude does this for you. If you work without Claude, do it yourself.

A feature is done when its acceptance criteria, API contract, tests, role checks, audit logs and analytics events are complete, and the PM has signed off.

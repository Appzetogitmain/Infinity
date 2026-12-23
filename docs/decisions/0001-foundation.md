# 0001: Foundation

Date: 2026-12-23. Status: accepted.

- React Native 0.87.1 without Expo, with three apps. Service providers use the Vendor app.
- PostgreSQL is the only database. Prisma is the query layer.
- Redis and BullMQ handle caching and background jobs.
- One modular backend instead of microservices.
- Hosting: VPS with a managed PostgreSQL database.
- TypeScript 6.0.3 and Prisma 7.10.1 are pinned, because typescript-eslint does not support TypeScript 7 yet and Prisma's command-line tool and client must match.

To change one of these, add a new file here and get the head's approval.

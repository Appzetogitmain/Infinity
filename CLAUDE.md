# Infinity

Follow `docs/TEAM_RULES.md` and `docs/ARCHITECTURE.md`. Most important:

- Read the module's spec in `docs/modules/` first. Do not guess answers to its open questions.
- Work only in the module the developer names. Ask before changing `backend/src/core`, `backend/prisma`, `shared` or `tooling`.
- Modules never import each other.
- Start new modules from `backend/src/modules/_template`.
- Change order status only through `changeOrderStatus`. Store money as whole paise.
- Use `shared/web-ui` and `shared/mobile-ui` components instead of new colours or buttons.
- This repository is public: never commit secrets, passwords or customer data.
- Before finishing, run `npm run typecheck`, `npm run lint` and the tests in each project you changed.

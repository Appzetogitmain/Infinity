# Infinity

One platform for many services: three mobile apps, two web panels and one API.

| Folder | What it is |
|---|---|
| `backend/` | API and background worker (Node, Express, PostgreSQL, Redis) |
| `frontend/customer-app`, `vendor-app`, `driver-app` | React Native apps |
| `frontend/admin-panel`, `vendor-panel` | React panels |
| `shared/` | API contracts and design system used by all of them |
| `deploy/` | Docker setup for the production server |
| `docs/` | Architecture, rules and setup |

**New here?** Read these in order:
1. [Setup](docs/SETUP.md): run everything on your PC
2. [Team rules](docs/TEAM_RULES.md): required for every pull request
3. [Architecture](docs/ARCHITECTURE.md): how the parts fit and who owns what
4. [Module specs](docs/modules/): features, notes and open questions for each of the 12 modules

To put it on a server, see [Deployment](docs/DEPLOYMENT.md).

The original client scope and developer brief are also in `docs/`.

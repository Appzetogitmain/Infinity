# Infinity

One platform for many services: three mobile apps, one web app and one API.

| Folder | What it is |
|---|---|
| `backend/` | API and background worker (Node, Express, PostgreSQL, Redis) |
| `apps/customer-app`, `vendor-app`, `driver-app` | React Native apps |
| `frontend/` | Web app: `/admin`, `/vendor` and `/developer` |
| `shared/` | API contracts and design system used by all of them |
| `deploy/` | Docker setup for the production server |
| `docs/` | Architecture, rules and setup |

**New here?** Read these in order:
1. [Setup](docs/SETUP.md): run everything on your PC
2. [Team rules](docs/TEAM_RULES.md): required for every pull request
3. [Database rules](docs/DATABASE.md): which database to use and what needs permission
4. [Architecture](docs/ARCHITECTURE.md): how the parts fit and who owns what
5. [What is built](docs/STATUS.md): what works, what is only a screen and what is waiting
6. [Module specs](docs/modules/): features, notes and open questions for each of the 12 modules
7. [Project context](docs/context/README.md): what is done, in progress and blocked

To put it on a server, see [Deployment](docs/DEPLOYMENT.md).

The original client scope and developer brief are also in `docs/`.

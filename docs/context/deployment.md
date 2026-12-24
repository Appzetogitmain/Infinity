# Deployment and databases

Read [Database rules](../DATABASE.md) before any database work.

**Status:** In progress

## Done

- Docker setup for the server
- Panels and API on one domain
- Shared development database with an automatic tunnel
- Mobile apps point to the live API

## In progress

- Nothing

## Next

- Get approval for [decision 0002](../decisions/0002-docker-deployment.md), which is still marked as proposed

## Blocked

- Nothing

## Log

- 2026-12-24, shubhamjamliya: copied the 127 sample Food and Grocery photos into the live file volume (`/storage/public`) and checked them against the originals. Nothing was deployed, and the live database was not touched: it has no restaurants, stores or products yet.
- 2026-12-24, shubhamjamliya: before the next deploy, the API needs a folder that survives restarts for uploaded photos (`STORAGE_ROOT`, a Docker volume). Without it photos stored as `/files/public/…` do not show on the live site. Nothing was deployed.
- 2026-12-23, Ankit: created this file from the state of the code.

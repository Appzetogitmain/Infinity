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

- Save the uploaded files (Docker volume `storage`) in the daily backup too
- Get approval for [decision 0002](../decisions/0002-docker-deployment.md), which is still marked as proposed

## Blocked

- Nothing

## Log

- 2026-12-24, Ankit: the live API now gets a Docker volume `storage` for uploaded files. Not deployed yet and not tried with Docker.
- 2026-12-24, shubhamjamliya: before the next deploy, the API needs a folder that survives restarts for uploaded photos (`STORAGE_ROOT`, a Docker volume). Without it photos stored as `/files/public/…` do not show on the live site. Nothing was deployed.
- 2026-12-23, Ankit: created this file from the state of the code.

#!/bin/bash
# Runs once, when the development database is first created.
set -euo pipefail

# In template1, so Prisma's temporary databases also have PostGIS.
psql -v ON_ERROR_STOP=1 -U postgres -d template1 -c 'CREATE EXTENSION IF NOT EXISTS postgis'
# Not a superuser. CREATEDB is needed by "prisma migrate dev".
psql -v ON_ERROR_STOP=1 -v password="$DEV_DB_PASSWORD" -U postgres <<'SQL'
CREATE ROLE infinity_dev LOGIN CREATEDB PASSWORD :'password';
CREATE DATABASE infinity_dev OWNER infinity_dev;
SQL

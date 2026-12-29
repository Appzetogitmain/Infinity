# Shared development database

The team shares one PostgreSQL database, `infinity_dev`, that runs on our server. For now the live site uses it too, so read the [Database rules](DATABASE.md) first.

You do not install or start anything for it. `npm run dev` opens a secure connection by itself and closes it on Ctrl+C.

## For developers

1. Ask the server admin for your access lines. They are personal, so do not share them.
2. In `backend/`, copy `.env.example` to `.env`. Replace its `DATABASE_URL` line with the four lines you received.
3. Run `npm install`, then `npm run dev`.

You should see `Connected to the development database.` These commands use it too: `dev:worker`, `db:migrate`, `db:deploy`, `db:seed` and `admin:create`.

Redis is not shared. Run `docker compose up -d redis` in the project root, or work without it: the API still starts, but shows Redis errors.

**Rules**

- Everyone sees the same data. Only one person runs `npm run db:migrate` at a time.
- If Prisma asks to **reset** the database, answer **no** and ask the team. A reset deletes everyone's data.
- `npm test` does not use this database, because the tests delete data. GitHub runs them with its own temporary database.
- Never put real customer data in it, and never commit `.env`.

| Message | Meaning |
|---|---|
| `All configured authentication methods failed` | Your access was removed, or `DB_TUNNEL_KEY` was not copied completely |
| `getaddrinfo ENOTFOUND` | The `DB_TUNNEL` line in `backend/.env` still has the earlier domain. Change only the part between `@` and `:` to `infinitysuperapp.com`. The keys stay the same. If it is already right, check your internet. |
| `Host denied` | `DB_TUNNEL_HOST_KEY` is wrong. If the server was replaced, ask for new lines. |
| `Timed out` or `ECONNREFUSED` | No internet, or the server is down |

## Photos

The database stores only the path of an uploaded photo. The file is in `backend/storage` on the PC where it was added. To share the files, run this in `backend/`:

```bash
npm run files:sync              # once
npm run files:sync -- --watch   # again every 30 seconds
```

It copies missing photos both ways between your PC and a development folder on our server. It never deletes or replaces a photo, and does not touch the live site. It needs `FILES_SYNC_LOGIN` in `backend/.env` (see `.env.example`).

## For the server admin

Run these in `~/infinity/deploy`.

**Turn it on (once):**

```bash
echo "DEV_DB_PASSWORD=$(openssl rand -hex 24)" >> .env
sed -i '/^COMPOSE_FILE=/ s/$/:docker-compose.dev-db.yml/' .env
docker compose up -d --wait postgres-dev
```

**Give or remove access:**

```bash
sudo ./dev-access.sh add rahul       # prints the lines for backend/.env
sudo ./dev-access.sh list
sudo ./dev-access.sh remove rahul
```

Each key can only reach the development database. It cannot open a terminal, read files or reach anything else on the server. Send the lines privately, never in Git or a group chat.

This database is not backed up.

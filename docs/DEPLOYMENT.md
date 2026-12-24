# Deployment

Everything runs in Docker on one server. The files are in `deploy/`.

| Address | What it serves |
|---|---|
| `https://DOMAIN/admin` | Admin panel |
| `https://DOMAIN/developer` | Developer panel |
| `https://DOMAIN/vendor` | Vendor panel |
| `https://DOMAIN/api/v1` | API for the panels and mobile apps |

The main page `/` opens the admin panel for now. `www` redirects to the main domain.

PostgreSQL, Redis and the API are reachable only inside Docker.

Our server is a Hostinger KVM 4 and the domain is `infinitysuperaap.com`.

**This server also runs Nginx for another live site. Do not remove or stop Nginx.** Docker listens only on the local port 8090, and Nginx passes our domain to it.

## 1. First deployment

You need an Intel/AMD Ubuntu or Debian VPS with at least 4 GB RAM.

**DNS:** in the Hostinger DNS panel add two A records, `@` and `www`, both pointing to the server IP.

**Check the server:** port 8090 must be free. This should print nothing:

```bash
sudo ss -ltnp | grep ':8090 '
```

**Docker** (skip if `docker compose version` already works):

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER    # then log out and back in
```

**Project:**

```bash
git clone https://github.com/Appzetogitmain/Infinity.git ~/infinity
cd ~/infinity/deploy
cp .env.example .env && chmod 600 .env
openssl rand -hex 24    # use as POSTGRES_PASSWORD
openssl rand -hex 32    # use as ENCRYPTION_KEY
nano .env               # fill in ACME_EMAIL, POSTGRES_PASSWORD and ENCRYPTION_KEY
./deploy.sh
docker compose run --rm migrate npm run db:seed    # first time only
```

**First admin account** (10 characters or more; the password is not shown while you type):

```bash
read -rsp 'Admin password: ' ADMIN_PASSWORD && export ADMIN_PASSWORD
docker compose run --rm -e ADMIN_PASSWORD migrate npm run admin:create -- you@example.com --developer
unset ADMIN_PASSWORD
```

**Nginx and HTTPS:**

```bash
sudo cp nginx-infinity.conf /etc/nginx/sites-available/infinity.conf
sudo ln -s /etc/nginx/sites-available/infinity.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx --redirect -d infinitysuperaap.com -d www.infinitysuperaap.com
```

If `nginx -t` shows an error, do not reload. Remove the link in `sites-enabled` and fix it first.

Check `https://infinitysuperaap.com/api/v1/health`. It should say `"status":"ok"`. Then sign in at `https://infinitysuperaap.com/admin`, and check that the other site still opens.

**A server used only for Infinity:** remove the `COMPOSE_FILE` line from `.env` and skip the Nginx and HTTPS step. Docker then uses ports 80 and 443 itself and gets the certificates.

**Daily backup:** run `crontab -e` and add:

```
0 2 * * * $HOME/infinity/deploy/backup.sh >> $HOME/infinity-backup.log 2>&1
```

Each backup is a `.dump` file with the database and a `.files.tar` file with the uploaded photos and documents. `restore.sh` restores only the database. To put the files back: `docker compose exec -T api tar -C /storage -xf - < backups/<file>.files.tar`.

These backups are on the same disk as the database. Also copy `deploy/backups/` to another place, or losing the server loses both.

Uploaded photos and documents are in the Docker volume `storage`, not in these backups. Save them with:

```bash
docker compose exec -T api tar -C /storage -cf - . > backups/files.tar
```

**Try it on your own PC:** set `DOMAIN=localhost` in `.env`, remove the `COMPOSE_FILE` line, run `./deploy.sh`, then open `https://localhost/admin`. The browser warns about the certificate, which is normal on a PC.

## 2. Deploy new code

**Once, on a server set up before `ENCRYPTION_KEY` existed:** add the key before deploying. This does nothing if the key is already there:

```bash
cd ~/infinity/deploy
grep -q '^ENCRYPTION_KEY=.' .env || printf '\nENCRYPTION_KEY=%s\n' "$(openssl rand -hex 32)" >> .env
```

Keep a private copy of the key outside the server. Database backups do not contain it, and without it the keys saved in the developer panel cannot be read.

After merging to `main`:

```bash
cd ~/infinity/deploy && ./deploy.sh
```

It pulls the code, builds, backs up the database, runs migrations and restarts. If the build or a migration fails, the old version keeps running.

**Before customers, partners or drivers can log in:** open Environment & Keys → SMS in the live developer panel and save the SMS India Hub API key, sender ID, DLT template ID and message. The message needs `##var##` where the code goes. Until then login answers "The code could not be sent". To test without SMS, switch on OTP & Login → Test phones there and list the phones: only those log in, with `123456`. Anyone who knows such a number can open its account, so switch it off before real customers use the apps.

To go back to an older version: `git checkout <commit>`, then `./deploy.sh --no-pull`. Return with `git checkout main`. This does not undo database migrations.

## 3. Move to a new server

1. A day before, lower the DNS TTL to 300 seconds.
2. New server: do the Docker and Project steps above, but copy `deploy/.env` from the old server and skip the seed. Keep or remove the `COMPOSE_FILE` line, as explained above.
3. Old server: stop the app so no orders are lost, then take the last backup.
   ```bash
   docker compose stop web api worker && ./backup.sh move
   ```
4. Copy the `move-....dump` file to the new server and run `./restore.sh <file>`. Before you stop the old API, save its uploaded files as shown under Daily backup. Then load them on the new server: `docker compose exec -T api tar -C /storage -xf - < backups/files.tar`.
5. Point the two DNS records to the new server, then get certificates there: the Nginx and HTTPS step, or `docker compose restart web` on a server without Nginx.
6. Check the health address. Keep the old server for a few days.

Redis is not moved. Let waiting background jobs finish before step 3.

## 4. Daily commands

Run these in `deploy/`.

| Task | Command |
|---|---|
| Status | `docker compose ps` |
| Logs | `docker compose logs -f --tail 100 api` (or `worker`, `web`, `postgres`) |
| Restart | `docker compose restart api worker` |
| Open the database | `docker compose exec postgres psql -U infinity` |
| Backup now | `./backup.sh` |
| Restore | `./restore.sh backups/<file>` |

**Never run `docker compose down -v`.** The `-v` deletes the database and the uploaded files.

| Problem | Check |
|---|---|
| No HTTPS | DNS points to this server, then run the `certbot` command again. Without Nginx: `docker compose logs web` |
| `Set ENCRYPTION_KEY in deploy/.env` | Add the key as shown in section 2. Until then every `docker compose` command and the daily backup stop with this message. The running site is not affected. |
| 502 error | `docker compose logs api` |
| Migration failed, next deploy says P3009 | Fix the migration, then `docker compose run --rm migrate npx prisma migrate resolve --rolled-back <migration name>` and deploy again |
| Build stops with "Killed" | Not enough memory. Add swap or RAM. |

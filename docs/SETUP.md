# Setup

You need Node 22.13 or newer, Git and Docker Desktop. For the apps you also need Android Studio (SDK) and JDK 17.

## 1. Backend

From the project folder:

```bash
docker compose up -d
cd backend
cp .env.example .env
npm install
npm run db:deploy
npm run db:seed
npm run dev
```

To use the team's shared database instead of a local one, see [Shared development database](DEV_DATABASE.md).

Open http://localhost:5000/api/v1/health. It should say `"status":"ok"`.
Run the background worker in a second terminal with `npm run dev:worker`.

## 2. Panels

```bash
cd frontend/admin-panel     # or vendor-panel
npm install
npm run dev
```

Admin opens on http://localhost:5173/admin and Vendor on http://localhost:5174/vendor/. The developer panel is at http://localhost:5173/developer.

Both admin and developer panels need an account. Create one from `backend/` with a password of 10 characters or more (leave out `--developer` for admin only):

```bash
ADMIN_PASSWORD='choose-a-password' npm run admin:create -- you@example.com --developer
```

In PowerShell, set `$env:ADMIN_PASSWORD = 'choose-a-password'` first, then run the `npm run` part. Running it again for the same email resets the password.

## 3. Apps

```bash
cd frontend/customer-app    # or vendor-app, driver-app
npm install
npm start
```

In a second terminal, with a phone or emulator connected:

```bash
adb reverse tcp:5000 tcp:5000
npm run android
```

**App Builder:** add the app as a **Git** project with app folder `frontend/customer-app`. Folder upload does not work, because it leaves out `shared/`.

## Checks before a pull request

| Command | Where |
|---|---|
| `npm run typecheck` and `npm run lint` | every project you changed |
| `npm test` | `backend` (needs Docker running) |
| `npm run build:check` | the apps and panels you changed |

If you change `shared/`, check every project that uses it. CI runs all of them.

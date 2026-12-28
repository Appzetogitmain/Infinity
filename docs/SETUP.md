# Setup

You need Node 22.13 or newer, Git and Docker Desktop. For the apps you also need Android Studio (SDK) and JDK 17.

## 1. Backend

Everyone uses the shared database `infinity_dev`. Do not create one of your own. Read the [Database rules](DATABASE.md) first, and get your access lines as described in [Shared development database](DEV_DATABASE.md).

From the project folder:

```bash
docker compose up -d redis
cd backend
cp .env.example .env   # then put your access lines in it
npm install
npm run dev
```

Open http://localhost:5000/api/v1/health. It should say `"status":"ok"`.
Run the background worker in a second terminal with `npm run dev:worker`.

Phone login and saved keys need `ENCRYPTION_KEY` in `backend/.env`. Everyone needs the same value, so ask Aman.

While no SMS keys are saved in the developer panel, every phone number logs in to a development server with the code `123456`. The [test phones](DATABASE.md) always do.

## 2. Web

```bash
cd frontend
npm install
npm run dev
```

One server serves all three panels: http://localhost:5173/admin, http://localhost:5173/vendor and http://localhost:5173/developer. Copy `frontend/.env.example` to `frontend/.env` to change the API address.

Both admin and developer panels need an account. Create one from `backend/` with a password of 10 characters or more (leave out `--developer` for admin only):

```bash
ADMIN_PASSWORD='choose-a-password' npm run admin:create -- you@example.com --developer
```

In PowerShell, set `$env:ADMIN_PASSWORD = 'choose-a-password'` first, then run the `npm run` part. Running it again for the same email resets the password.

## 3. Apps

```bash
cd apps/customer-app        # or vendor-app, driver-app
npm install
npm start
```

In a second terminal, with a phone or emulator connected:

```bash
npm run android
```

To try an app in a browser instead, run `npm run web` in the app folder and open http://localhost:5174 (Customer), http://localhost:5175 (Vendor) or http://localhost:5176 (Driver). It uses the backend on your PC, and is a preview only: check real behaviour on a phone.

On Windows, `start-all.bat` in the project root starts the backend, the web panels and the three apps in the browser, all in one terminal: type `.\start-all.bat` in the VS Code terminal and press Ctrl+C to stop. The web panels started this way use the backend on your PC. Install the packages of each first.

The apps use the live API. To use the backend on your PC, change the address in the app's `src/api.ts` to `http://localhost:5000/api/v1` and run `adb reverse tcp:5000 tcp:5000`. Do not commit that change.

The Customer and Driver apps log in through the API, so they need a backend with the phone login. While no SMS keys are saved, a backend that is not in production accepts the code `123456`. Food, rides and the Driver app also ask for the phone's location. Run `npm install` and `npm run android` again after pulling, because both apps have new native packages for location and payment.

A new driver has to be approved in the admin panel, in the Taxi section, before going online. Rides also need the background worker.

For Google's map in the Customer and Driver apps, put `GOOGLE_MAPS_ANDROID_API_KEY=` with the key in `backend/.env` before building. Ask Aman for it and never commit it. Without it the apps show a free map.

**App Builder:** add the app as a **Git** project with app folder `apps/customer-app`. Folder upload does not work, because it leaves out `shared/`.

## Checks before a pull request

| Command | Where |
|---|---|
| `npm run typecheck` and `npm run lint` | every project you changed |
| `npm run test:unit` | `backend` |
| `npm test` | `backend`, only with the local Docker database, because it deletes data |
| `npm run build:check` | the apps and the web app, if you changed them |

If you change `shared/`, check every project that uses it. CI runs all of them.

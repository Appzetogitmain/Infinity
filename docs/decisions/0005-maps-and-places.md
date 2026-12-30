# 0005: Maps, places and road distance

Date: 2026-12-24. Status: proposed, needs the head's approval.

**Maps on the screen** (since 2026-12-25)

Google's own map is shown first, as Aman asked for the taxi module. The free map takes over when a build has no key, when Google refuses the key, or when its map does not start (15 seconds in the apps, 10 in the admin). Google writes a refused key only in the log of the app, so the apps read their own log (`GoogleMapPackage.kt`).

| Where | Google | Free map |
|---|---|---|
| Customer app | `react-native-maps` | MapLibre with OpenFreeMap |
| Driver app | `react-native-maps` | Our own `FreeStreetMap`: pictures of Google's Map Tiles API when `GET /places/map-key` gives a key that may use it, otherwise of OpenStreetMap |
| Admin | Maps JavaScript API | Leaflet with OpenStreetMap pictures |

- **Key for the apps:** Google's Android map needs its key inside the app. Put `GOOGLE_MAPS_ANDROID_API_KEY=` in `backend/.env`, or in the environment of the build. `android/app/build.gradle` reads it. Never write it in the manifest: this repository is public.
- **Key for the admin:** "Google Maps browser key" in the developer panel. Signed-in admins get it (`GET /mobility/admin/map`), and signed-in app users for the pictures in the Driver app (`GET /places/map-key`). While it is empty, the Food admin maps take the server key instead (`GET /food/admin/map-key`, since 2026-12-30), so admins’ browsers see that key. A key that is restricted to our website does not work for those pictures; the Driver app then uses OpenStreetMap.
- Anyone can read these two keys out of an app or a page. Use separate keys and restrict each in Google Cloud: the app key to our package names and signing certificates, the browser key to our website. The server key stays on the server.
- The free maps have no promise that they are always up. Their OpenStreetMap credit must stay visible, and so must Google's name on its map.
- The browser previews of the apps always show the free map.

**Places and distance (`core/location`)**

- For places and distances the apps never call Google. The backend does, with `GOOGLE_MAPS_SERVER_API_KEY` from the developer panel or else from `backend/.env`. Answers are kept in Redis for a while to save cost.
- Without a key or an answer, the customer chooses the place on the map and types the address, and the road distance is estimated from the straight line. A booking never fails because of the map service.
- The server measures every distance. A distance or price from an app is never used.

**Driver app**

- "Show the way" opens Google Maps with the pickup, or with all stops and the drop.

**Open**

- With the real key (2026-12-25), place search and addresses work on the live site. Google refuses the road distance (`PERMISSION_DENIED`) until **Routes API** is allowed for the key in Google Cloud, so distances are estimated and the map shows no road.
- Separate, restricted keys for the apps, the admin and the server. Today one key is used for the apps and the server.

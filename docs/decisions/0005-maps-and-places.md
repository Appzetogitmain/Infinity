# 0005: Maps, places and road distance

Date: 2026-12-24. Status: proposed, needs the head's approval.

**Map in the Customer app**

- Since 2026-12-25 the ride pages use MapLibre (`src/modules/mobility/RideMap.tsx`), which the location pages already had. It needs no key in the app. It replaces our own `StreetMap.tsx`.
- The map comes from OpenFreeMap. It is free and needs no key, but nobody promises that it is always up. Before many customers use the app, choose a paid provider and change `MAP_STYLE`. The browser preview uses OpenStreetMap pictures. The OpenStreetMap credit must stay visible.

**Places and distance (`core/location`)**

- The apps never call Google. The backend does, with `GOOGLE_MAPS_SERVER_API_KEY` from the developer panel or else from `backend/.env`, so no key is in an app. Answers are kept in Redis for a while to save cost.
- Without a key or an answer, the customer chooses the place on the map and types the address, and the road distance is estimated from the straight line. A booking never fails because of the map service.
- The server measures every distance. A distance or price from an app is never used.

**Driver app**

- It has a small map of its own (`src/StreetMap.tsx`) without a native package. "Show the way" opens Google Maps with the pickup, or with all stops and the drop.

**Open**

- With the real key (2026-12-25), place search and addresses work on the live site. Google refuses the road distance (`PERMISSION_DENIED`) until **Routes API** is allowed for the key in Google Cloud, so distances are estimated and the map shows no road.
- Which map provider to pay for.

# 0005: Maps, places and road distance

Date: 2026-12-24. Status: proposed, needs the head's approval.

**Map in the Customer app**

- The map is our own small component (`StreetMap.tsx`) that shows pictures from OpenStreetMap. It needs no native package and no key in the app.
- OpenStreetMap allows this for testing and light use only. Before many customers use the app, choose a paid provider and change `tileUrl` in `StreetMap.tsx`. The OpenStreetMap credit must stay visible.

**Places and distance (`core/location`)**

- The apps never call Google. The backend does, with `GOOGLE_MAPS_SERVER_API_KEY` from the developer panel, so no key is in an app. Answers are kept in Redis for a while to save cost.
- Without a key or an answer, the customer chooses the place on the map and types the address, and the road distance is estimated from the straight line. A booking never fails because of the map service.
- The server measures every distance. A distance or price from an app is never used.

**Driver app**

- It has no map. "Show the way" opens Google Maps with the pickup or drop.

**Open**

- Not tested with a real Google key yet.
- Which map provider to pay for.

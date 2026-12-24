# Driver app

**Status:** In progress

## Done

- Login with mobile number and OTP
- Sign-up in 3 steps: driver, vehicle (Mini Cab, Bike, Auto) and document photos
- "Under review" screen, home with the online switch, and profile
- Trips and Earnings tabs. They are empty until rides are connected.
- Own "night drive" design: charcoal and taxi yellow colours in `src/ui.tsx`, an animated splash with sound, and a moving night city on login and home. Artwork sources are in `design/driver`.
- The driver is remembered on the phone
- Field checks for licence, vehicle number and dates, with tests (`npm test`)

## In progress

- Nothing

## Next

1. Ride offer, active trip, OTP, cash and map, using sample rides
2. Background location and ringing for new requests (Android)
3. Real backend, then earnings and withdrawals

SOS, "rider did not come" and continuing a trip offline also have to be built.

## Blocked

- Login is not real yet. It uses a test code in development and is unavailable in release builds. It needs partner login in core.
- Sign-up sends nothing. Details and photos stay on the phone, and approval is a test button, until partner KYC exists in core.
- The online switch only changes the screen. It needs dispatch and location in core.
- The client has to confirm the document list in `src/modules/mobility/vehicles.ts`

## Log

- 2026-12-23, Ankit: redesigned the whole app with its own colours and splash. The login page has no logo. The Driver app no longer uses the shared purple on purpose.
- 2026-12-23, Ankit: added the Infinity Driver logo as app icon and on the login screen. Tested all screens on an Android 14 phone.
- 2026-12-23, Ankit: built login, sign-up, home and profile. The flow and field rules follow an earlier driver app. Its trip, location and ringing code will be adapted next.
- 2026-12-23, Ankit: created this file from the state of the code.

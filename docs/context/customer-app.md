# Customer app

**Status:** In progress

## Done

- Splash with sound
- Login, home, profile and offline screens
- Search of services on the home screen, and voice search on Android
- The logged-in user is remembered on the phone

## In progress

- Login connected to the backend, on branch `feature/customer-login`. Not merged, see [core.md](core.md).

## Next

- Connect login to the backend
- Open each module from its home card when the module is built

## Blocked

- Login is not real yet. It uses a test code in development and is unavailable in release builds. It needs customer login in core.
- City and profile photo are samples until location and photo upload exist

## Log

- 2026-12-24, Ankit: test APKs come from `test/customer-login-dev`, which accepts a fixed test code. Never merge that branch.
- 2026-12-23, Ankit: created this file from the state of the code.

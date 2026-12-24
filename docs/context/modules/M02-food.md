# M02: Food & Dining

Owner: Dev 3 · Folder: `food` · [Spec](../../modules/M02-food.md)

**Status:** In progress

## Done

- Food API: restaurants, menu, quote, orders, coupons, fees, reports and saved texts. Details in [the spec](../../modules/M02-food.md#what-is-built).
- Customer app: ordering with cash on delivery and order tracking
- Admin panel pages connected to the API, except those marked "Screen only"
- Vendor app: restaurant registration, orders, menu and settings. Accepting a live order is not yet tested there.

## In progress

- Nothing

## Next

- Connect the Driver app
- Get the open questions answered

## Blocked

- 3 [open questions](../../modules/OPEN_QUESTIONS.md) still need a decision. The first version uses temporary answers.
- Drivers have no app for Food yet, so an order cannot be delivered from the apps

## Log

- 2026-12-24, shubhamjamliya: added to the Customer app Food screens: a "View All" page for the dish rows, dishes in the search results, an "Order placed!" page after checkout, a back-to-top button, voice search (Android) and a footer. Checks pass; still not looked at on a phone.
- 2026-12-24, shubhamjamliya: gave the Customer app's Food screens a new layout, modelled on the food tab of another of our apps: purple top with the address and a greeting, search with Veg Mode, cuisine circles, dish rows, restaurant rows, restaurant page with a photo on top, round cart bar, new cart, orders and tracking pages. Same purple, same API and flow. The dish rows read the menus of the first 6 open restaurants, because the API has no dish feed. Typecheck, lint and tests pass, but nobody has looked at it on a phone or in the browser preview yet.
- 2026-12-24, shubhamjamliya: added the restaurant side of the Vendor app.
- 2026-12-24, shubhamjamliya: built the Food API, the Customer app screens and the admin pages.
- 2026-12-23, Ankit: created this file from the state of the code.

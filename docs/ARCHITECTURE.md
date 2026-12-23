# Architecture

## Main idea

There is one backend, split into modules. Each module covers one business area, such as food or healthcare. Things every module needs (login, orders, payments, notifications) are built once in `backend/src/core`.

The same module name is used in every project. The owner of `food` works in:

- `backend/src/modules/food`
- `backend/prisma/schema/food.prisma`
- `shared/contracts/food`
- `src/modules/food` in each app and in `frontend/`

## Orders

Every ride, food order, appointment or repair is one row in `orders`. The module keeps its extra fields in its own table, linked by order id. Payments, refunds, history and reports can then work the same way for all modules.

Each module declares its allowed status changes in `<module>.flow.ts`. `core/orders` checks each change and records it in `order_events`.

## Start a new module

1. Copy `backend/src/modules/_template` to your module folder and rename the files.
2. Put your contracts in `shared/contracts/<module>/`.
3. Set the flow, routes and permissions.
4. Add the module to `backend/src/modules/index.ts`.
5. Copy and adapt the template tests.

The template has no login check yet, so it is switched off in production. Do not copy its `customerId` input; use the logged-in user once login exists.

## Shared code without workspaces

Each project has its own `package.json` and lockfile, and uses `shared/` directly as source code. There are no npm workspaces, because App Builder installs packages inside the app folder. Packages used in `shared/`, such as `zod`, must have the same version in every project.

## Owners

| Person | Core parts | Modules |
|---|---|---|
| Head | Login and roles, orders, payments, quotations, audit | Home Services, Repairs, B2B |
| Dev 2 | Location, dispatch, live tracking, `mobile-core` | Mobility, Laundry, Pet Care |
| Dev 3 | Partner KYC, catalog, search, inventory, cart, `web-ui` | Food, Grocery, Warehousing |
| Dev 4 | Booking, subscriptions, notifications, reviews, video, `mobile-ui` | Healthcare, Fitness, Beauty |

## Milestones

0. **Setup:** this skeleton
1. **Core:** login → order → pay → refund works
2. **Pilot:** Home Services, Mobility, Food and Beauty work end to end
3. **Remaining 8 modules**
4. **Launch:** security, load and device testing, then store submission

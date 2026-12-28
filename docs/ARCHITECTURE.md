# Architecture

## Main idea

There is one backend, split into modules. Each module covers one business area, such as food or healthcare. Things every module needs (login, orders, payments, notifications) are built once in `backend/src/core`.

The same module name is used in every project. The owner of `food` works in:

- `backend/src/modules/food`
- `backend/prisma/schema/food.prisma`
- `shared/contracts/food`
- `src/modules/food` in each app and in `frontend/`

For what exists today, see [What is built](STATUS.md).

## Orders

Every ride, food order, appointment or repair is one row in `orders`. The module keeps its extra fields in its own table, linked by order id. Payments, refunds, history and reports can then work the same way for all modules.

Each module declares its allowed status changes in `<module>.flow.ts`. `core/orders` checks each change and records it in `order_events`.

A module saves its own rows together with the order by passing `alsoSave` to `createOrder` or `changeOrderStatus`. If it throws, nothing is saved.

## Login

| Who | How | Guard in the routes | Signed-in person |
|---|---|---|---|
| Staff | Email and password, `/api/v1/admin/auth/login` or `/developer/auth/login` | `requireStaff('admin')` | `staffOf(res)` |
| Customers, partners, drivers | Phone and SMS code, `/api/v1/accounts/<role>/otp` and `/login` | `requireAccount('customer')` | `accountOf(res)` |

Both send `Authorization: Bearer <token>`. Every query for an account must also be limited to that account's own rows: a role alone does not make an order yours. An order of someone else is "not found".

Drivers also need an admin's approval before they can take jobs: `readyDriver(accountId, job)` in `core/partners-kyc`. The captain chooses the jobs (`PUT /driver/jobs`). Partners sign up with documents there too (`partners.service.ts`); an admin approves each of their services.

## Web panels

`frontend/` is one project with three panels: `/admin`, `/vendor` and `/developer`, and the public landing page at `/` (`frontend/src/landing`). The admin pages of a module are listed in `frontend/src/modules/<module>/admin.ts`, with its sidebar headings, columns and fields. A page is a screen only until it has a `Content` component that reads the module's API with `adminSession.moduleRequest`.

## Keys and settings

- `backend/.env` holds only what the server needs to start: database, Redis, port and `ENCRYPTION_KEY`.
- Keys for SMS, maps, payments and Firebase are saved in the developer panel. They are encrypted with `ENCRYPTION_KEY` in `app_settings`. Read them with `getAppSettings()`.
- Each module can be switched off in the developer panel. Its API then answers 404.

## Background jobs

Add a job to `backend/src/jobs/index.ts`. If it repeats, add its interval to `schedules` there. The worker needs Redis.

## Start a new module

1. Copy `backend/src/modules/_template` to your module folder and rename the files.
2. Put your contracts in `shared/contracts/<module>/`.
3. Set the flow, routes and permissions.
4. Add the module to `backend/src/modules/index.ts`.
5. Copy and adapt the template tests.

The template has no login check, so it is switched off in production. Do not copy its `customerId` input: use `requireAccount('customer')` and `accountOf(res).id`. `modules/food` is a complete example.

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

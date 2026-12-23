# What is built

Last updated: 2026-12-23. Update this page in the same change as the code it describes.

**Works** means the code runs and its tests pass. **Screens only** means the page can be opened but shows no real data. A feature is ticked as done in the module specs only after the PM signs off.

## Backend

| Part | State | Where |
|---|---|---|
| Staff login for the admin and developer panels | Works | `core/auth/sessions.ts` |
| Phone login for customers, partners and drivers | Works. No app uses it yet. | `core/auth/accounts.ts`, `otp.ts`, `sms.ts` |
| Driver applications, approval and online status | Works. No document upload yet. | `core/partners-kyc/drivers.ts` |
| Orders and their history | Works | `core/orders` |
| Categories, module on/off switches, audit log | Works | `core/catalog`, `core/settings`, `core/audit` |
| Keys saved from the developer panel, encrypted | Works | `core/settings/app-settings.ts` |
| Food & Dining API | Works, without the parts listed in [M02](modules/M02-food.md) | `modules/food` |
| Payments, refunds, wallet, payouts | Not started | `core/payments` |
| Notifications, reviews, locations and zones, booking, media upload | Not started | `core/` |
| Mobility, Grocery, Home Services and the other modules | Not started | `modules/` |

## Web

| Part | State |
|---|---|
| Admin panel: login, dashboard, categories | Works |
| Admin panel: Food pages | 21 pages work with the API, listed in [M02](modules/M02-food.md). The others are screens only. |
| Admin panel: Grocery pages | Screens only |
| Admin panel: other pages | Show "coming soon" |
| Developer panel: login, module switches, keys, mobile app keys, image storage, developers | Works |
| Vendor panel | Shows only the API health |

## Apps

| App | State |
|---|---|
| Customer | Splash, login, home, profile and offline screens. Login uses a test code on the phone and does not call the API yet. |
| Vendor, Driver | Start screen only |

## Waiting

- **Migration `20261224090000_accounts_and_food`** adds 14 tables and changes no existing one. It ran on `infinity_dev` on 23 December 2026. It has not run on the live database: the next deployment runs it there.
- **The head's approval** for the changes in `core`, `prisma` and `shared`: see [decision 0003](decisions/0003-phone-login-and-food.md).
- **The worker's repeating job** that cancels unanswered food orders. The job itself is tested. Its one-minute schedule has not been tried with Redis yet.

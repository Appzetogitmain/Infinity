# What is built

Last updated: 2026-12-23. Update this page in the same change as the code it describes.

**Works** means the code runs and its tests pass. **Screens only** means the page can be opened but shows no real data. A feature is ticked as done in the module specs only after the PM signs off.

## Backend

| Part | State | Where |
|---|---|---|
| Staff login for the admin and developer panels | Works | `core/auth/sessions.ts` |
| Phone login for customers, partners and drivers | Works. The Customer app uses it. | `core/auth/accounts.ts`, `otp.ts`, `sms.ts` |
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
| Landing page at `/` | Works. No sign-up, contact form or app store links yet |
| Admin panel: login, dashboard, categories | Works |
| Admin panel: Food pages | Most pages work with the API. [M02](modules/M02-food.md) lists the ones that are still screens only. |
| Admin panel: Grocery pages | Screens only |
| Admin panel: other pages | Show "coming soon" |
| Developer panel: login, module switches, keys, mobile app keys, image storage, developers | Works |
| Vendor panel | Shows only the API health |

## Apps

| App | State |
|---|---|
| Customer | Splash, login, home, profile and offline screens. Login uses the API. The Food card opens Food & Dining: find a restaurant, order and follow the order. The other cards do not open yet. Tested on an Android emulator, not on iOS. |
| Vendor | Login, choice of business type, and the restaurant side of Food. Seller and service provider are "Coming soon". |
| Driver | Ankit's screens for rides. Not connected to the backend. |

## Waiting

- **Customer login on the live site.** The new Customer app needs the phone login of this backend, so login fails on the live API until it is deployed and the SMS keys are saved in the developer panel.
- **Migration `20261224090000_accounts_and_food`** adds 14 tables and changes no existing one. It ran on `infinity_dev` on 23 December 2026. It has not run on the live database: the next deployment runs it there.
- **The head's approval** for the changes in `core`, `prisma` and `shared`: see [decision 0003](decisions/0003-phone-login-and-food.md).
- **The worker's repeating job** that cancels unanswered food orders. The job itself is tested. Its one-minute schedule has not been tried with Redis yet.

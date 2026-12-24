# 0003: Phone login, drivers and the Food tables

Date: 2026-12-23. Status: proposed, needs the head's approval.

**Phone login (`core/auth`)**

- Customers, partners and drivers are in one `accounts` table. One phone number can have one account for each role. Staff stay in `admin_users`.
- Login is a 6-digit code by SMS. The database stores a keyed hash of the code, made with `ENCRYPTION_KEY`, never the code.
- A code lasts 5 minutes, works once and allows 5 tries. A phone can ask for one code every 30 seconds and 5 an hour.
- Sessions last 90 days. Only a hash of the token is stored, and the account is checked on every request, so blocking an account ends its sessions at once.
- SMS India Hub sends the codes, with the keys from the developer panel. SMSWala is in the panel but not supported yet.
- Without SMS keys, a development server accepts the code `123456`. A production server refuses to send a code.

**Drivers (`core/partners-kyc`)**

- One driver profile is shared by every module, so a driver approved once can later work for Food, Grocery and Mobility.

**Orders (`core/orders`)**

- `createOrder` and `changeOrderStatus` take an optional `alsoSave`. A module uses it to save its own rows in the same transaction, so an order is never half saved.

**Food**

- The rules follow the team's existing food product, rewritten for PostgreSQL and whole paise.
- Fees and rules are one checked JSON value in `food_settings`, so a new setting needs no migration.

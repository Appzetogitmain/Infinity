# Core and shared code

**Status:** In progress

## Done

- Order engine: create, read and change status, with history and duplicate protection
- Staff login for the admin and developer panels
- Phone login for customers, partners and drivers (`core/auth/accounts.ts`, `otp.ts`, `sms.ts`)
- Driver applications, approval and online status (`core/partners-kyc/drivers.ts`). No document upload.
- Categories: list, add and edit. The database table is now called `modules`.
- Module on/off switches
- Audit log for staff actions
- Developer keys, stored encrypted in the database. Needs `ENCRYPTION_KEY`.

## In progress

- Nothing

## Next

- Payments, partner KYC documents, location, dispatch, booking, notifications and the other empty core folders

## Blocked

- Payments, notifications and location are not built

## Log

- 2026-12-24, shubhamjamliya: new contracts for the Food and Grocery admin pages in `shared/contracts/food` and `shared/contracts/grocery`, and seven migrations that only add, applied to the development database (`20261226100000` to `20261226108000`, listed in the Food and Grocery logs). Pull before you run `prisma migrate`, or Prisma will not know them. Needs the head's review.
- 2026-12-24, shubhamjamliya: migration `20261224220000_staff_roles` is applied to the development database. `requireModuleAccess` exists but is attached to no route, so a role limits nothing yet.
- 2026-12-24, shubhamjamliya: staff accounts and roles added in `backend/src/core/staff` (API at `/api/v1/admin/staff`, contract `shared/contracts/staff.ts`, screen `AdminUsersPage` in `frontend/src/admin/staff`). A role lists the modules and page groups its holders may open; an admin without a role is an Owner, opens everything and is the only one who manages admins and roles. Migration `20261224220000_staff_roles` (`staff_roles`, `staff_role_assignments`) is written but **not applied**. `requireModuleAccess(moduleId)` is not attached to any route yet and no module page shows the screen yet, so roles limit nothing so far. Needs the head's review.
- 2026-12-24, shubhamjamliya: migration `20261224190000_support` (`support_tickets`, `support_messages`) is applied to the development database. The admin screen is in `frontend/src/admin/support`; no module page shows it yet.
- 2026-12-24, shubhamjamliya: shared help and support added in `backend/src/core/support` (tables in `support.prisma`, contracts in `shared/contracts/support.ts`): tickets, enquiries, complaints and order help are one table told apart by `kind`, with a conversation. The apps use `/api/v1/support/tickets` (own tickets only) and the contact form `POST /api/v1/support/enquiries` (no login, 5 an hour per address); staff use `/api/v1/admin/support`. The admin screen is `SupportTickets` in `frontend/src/admin/support`; **no module page uses it yet and no app screen exists**. Only unit tests; the migration `20261224190000_support` is written but **not applied to any database**. A customer has no way to upload a photo yet (uploads are for staff only). Needs the head's review.
- 2026-12-24, shubhamjamliya: file storage added in `backend/src/core/media/files.ts`. Photos are kept in `backend/storage` (not in Git; set `STORAGE_ROOT` to move it) and served without login at `/api/v1/files/public/…`; an admin uploads with `POST /api/v1/files`. The database stores the path `/files/public/…` and each app puts the API address in front (`fileUrl` in `shared/contracts/files.ts`), so photo fields now accept an https link or such a path. Needs the head's review. **The live server has no storage folder yet**: it needs a volume for `STORAGE_ROOT` before a deploy, and the files copied there.
- 2026-12-24, shubhamjamliya: the delivery address contract moved to `shared/contracts/addresses.ts`. Food exports it as before, so nothing else changes. Needs the head's review.
- 2026-12-24, shubhamjamliya: phone login is now on `main`, with the migration already in the development database. `feature/customer-login` overlaps with it, so do not merge that branch without agreeing which one to keep.
- 2026-12-24, Ankit: noted the unmerged customer login. Do not apply its migration to the development database.
- 2026-12-23, Ankit: changed the shared colours from teal to the purple of the Customer app. This also changes the Vendor app and the web panels.
- 2026-12-23, Ankit: created this file from the state of the code.

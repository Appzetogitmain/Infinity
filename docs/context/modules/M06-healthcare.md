# M06: Healthcare & Medical

Owner: Dev 4 · Folder: `healthcare` · [Spec](../../modules/M06-healthcare.md)

**Status:** In progress

The first release is written: find a doctor, clinic or hospital and book an appointment. **It has never run against a database**: type check, lint, unit tests and builds pass, the integration tests have not run yet, and no screen was opened.

## Done

- Nothing yet

## In progress

- API (`backend/src/modules/healthcare`): clinics and hospitals, doctors, free times, appointments, payment online, from the wallet or at the clinic, refunds, feedback, settings. Appointments: requested, confirmed, arrived, completed, with rejected, cancelled, expired and did not come
- An admin approves the clinic **and** each doctor's registration number. A new name, qualification, council, number or specialty hides the doctor until it is checked again
- Customer app, Vendor app and admin pages (Dashboard, Appointments, Doctors, Clinics and Hospitals, Settings)
- **Hidden from customers**: the card opens only in a development build (`built` in `apps/customer-app/App.tsx`), until the compliance is signed off. The Vendor app opens it for approved partners
- 112 and 108 on the first page, and on the offline page of the whole Customer app, which covers every module without internet
- Only the name, age and phone of the patient are kept. No symptoms, records or prescriptions. Push messages name nobody, and every look of an admin at the appointments is in the audit log

## Next

- Head's review of `shared/contracts/healthcare`, `healthcare.prisma`, the relation line on `Order` and the job `healthcare.sweep`
- Push, and read the result of `tests/healthcare.int.test.ts` on GitHub
- Apply `20270109090000_healthcare` (only new tables) to `infinity_dev` after a backup, then try it with the three test phones
- Change the opening hours of an approved clinic in the Vendor app: the API can (`PATCH`), the app has no page yet. Doctors have their own hours and days off
- Move an appointment to another time. Now: cancel and book again
- A doctor who works at two clinics is two entries, so both can be booked at the same time
- Not in this release: online consultation, records, home care, ambulance coordination, check-up packages

## Blocked

- Nobody is named for the compliance sign-off ([open questions](../../modules/OPEN_QUESTIONS.md))
- The PM must confirm: the scope, paying online or at the clinic, a full refund when the clinic cancels, and that commission and late fee are 0 until an admin sets them

## Log

- 2026-12-29, rituRajsinghchouhan: wrote the first release: API, Customer app, Vendor app and admin pages. New migration `20270109090000_healthcare`, not applied to any database. Run `npx prisma generate` after pulling.
- 2026-12-29, rituRajsinghchouhan: scope of the first release agreed and the open questions updated. Work is on `feature/M06-healthcare`.
- 2026-12-23, Ankit: created this file from the state of the code.

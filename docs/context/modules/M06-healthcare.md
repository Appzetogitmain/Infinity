# M06: Healthcare & Medical

Owner: Dev 4 · Folder: `healthcare` · [Spec](../../modules/M06-healthcare.md)

**Status:** In progress

Code for all 15 features of the spec is written: doctors, clinics and appointments, online consultation by video, audio and chat, care at home, check-up packages, medical records and ambulances. The specialties cover dental, eye, women, children, elderly, mental wellness and physiotherapy at a clinic. The tables are in `infinity_dev` since 2026-12-30, with demo clinics, and the lists for customers were read from there. Booking, paying and the Vendor and admin pages were not tried with the database, nor any screen on a phone. The integration tests run on GitHub. No call was ever made.

## Done

- Nothing yet

## In progress

- API (`backend/src/modules/healthcare`): clinics and hospitals, doctors, free times, appointments, payment online, from the wallet or at the clinic, refunds, feedback, settings. Every kind of appointment (`mode`) uses the same flow, payment and refund: requested, confirmed, arrived, completed, with rejected, cancelled, expired and did not come
- **Online consultation** (`calls.service.ts`, `shared/mobile-ui/CallRoom.tsx`): video or audio with Agora, paid online first. It can be joined from 10 minutes before the start to 15 minutes after the end, and counts as arrived when both sides joined. If the clinic never joins, the customer gets everything back by itself. Hidden until the Agora keys are in the developer panel. Nothing is recorded. See [decision 0006](../../decisions/0006-healthcare-calls-and-records.md)
- **Chat consultation** (`chat.service.ts`, `shared/mobile-ui/ChatRoom.tsx`): the customer agrees while booking that the messages are kept. They are encrypted, and only the two sides read them, the clinic until 7 days after. Writing is possible from 10 minutes before the start to 15 minutes after the end, and the first message of a side counts as joining. It has the same switch as the medical records, so it is off too
- **Ambulances** (`ambulances.service.ts`): clinics and hospitals add theirs, and an admin checks the number. Customers see those nearby and call them; the app books nothing, so nobody waits for an answer in the app. 112 and 108 are always above the list
- **Care at home and check-ups** (`offers.service.ts`): nurse, attendant, patient care, physiotherapy and packages of tests, offered by a clinic and checked by an admin. A visit at home has a largest distance, keeps the way to the next patient free, and a clinic can serve several patients at once
- **Medical records** (`records.service.ts`): switched off, and every route is "not found", until `HEALTHCARE_RECORDS_ENABLED` is on in the developer panel. **Do not switch it on before the compliance sign-off.** The file and its name are encrypted, the customer agrees before each upload, shares a record with the clinic of one appointment until 7 days after it, sees who opened it, and can delete it. Admins cannot open records
- An admin approves the clinic, each doctor's registration number **and** each service. A change of what was checked hides it until it is checked again
- **The first page of the Customer app is written by an admin** (`settings.service.ts`, keys `home` and `banners` of `health_settings`): its words, banners, the order of its parts, and the name, picture and switch of every service and specialty. Until something is saved, or without internet, the app uses the defaults of the contract. 112 and 108 always show and cannot be switched off
- The look is blue (`#1660E8`) in the Customer and Vendor app, each in its own `parts.tsx`. The card on the home page of the app and the badge in the admin menu are still teal: they are shared
- Customer app, Vendor app and admin pages (Dashboard, Appointments, Doctors, Home Care and Check-ups, Ambulances, Clinics and Hospitals, Banners, App Home Page, Settings)
- **Hidden from customers**: the card opens only in a development build (`built` in `apps/customer-app/App.tsx`), until the compliance is signed off. The Vendor app opens it for approved partners
- 112 and 108 on the first page, and on the offline page of the whole Customer app, which covers every module without internet
- For an appointment only the name, age and phone of the patient are kept, and the address for care at home. No symptoms. Push messages name nobody, and every look of an admin at the appointments is in the audit log

## Next

What is left, with who can do it, is in [Remaining things](../REMAINING.md).

## Blocked

- Nobody is named for the compliance sign-off ([open questions](../../modules/OPEN_QUESTIONS.md))
- The PM must confirm: the scope, paying online or at the clinic, a full refund when the clinic cancels, and that commission and late fee are 0 until an admin sets them

## Log

- 2026-12-30, for shubhamjamliya: the migrations are applied to `infinity_dev`, after a copy of it. `src/scripts/seed-healthcare.ts` adds three demo clinics in Indore for the test vendor. A medical record no longer opens with a changed link (`readLink`): the first run of the integration tests on GitHub found it.
- 2026-12-30, for shubhamjamliya: blue look, a new first page with lists on a page of their own (`Home.tsx`, `Browse.tsx`, `cards.tsx`), and the admin pages Banners and App Home Page. No new migration, but it needs the table `health_settings` of the first one. Seen in the browser preview with stand-in answers only, not on a phone and not with a database.
- 2026-12-30, for shubhamjamliya: `main` merged into `feature/M06-healthcare`, and the branch merged into `main`. Not deployed. Healthcare stays hidden from customers in release builds.
- 2026-12-30, rituRajsinghchouhan: chat consultation (switched off with the medical records) and ambulances. New migration `20270111090000_healthcare_chat_ambulances`, not applied to any database. Run `npx prisma generate`.
- 2026-12-29, rituRajsinghchouhan: online consultation (Agora), care at home, check-up packages and medical records (switched off). New migration `20270110090000_healthcare_online_home_checkup_records`, not applied to any database. Run `npm install` in `backend` and both apps, `npx prisma generate`, and build the apps again.
- 2026-12-29, rituRajsinghchouhan: wrote the first release: API, Customer app, Vendor app and admin pages. New migration `20270109090000_healthcare`, not applied to any database. Run `npx prisma generate` after pulling.
- 2026-12-29, rituRajsinghchouhan: scope of the first release agreed and the open questions updated. Work is on `feature/M06-healthcare`.
- 2026-12-23, Ankit: created this file from the state of the code.

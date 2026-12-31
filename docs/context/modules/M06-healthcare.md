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
- **Coupons and withdrawals** (`coupons.service.ts`, `withdrawals.service.ts`): the same rules as in Beauty. The platform pays the coupon, and commission is on the full fee. The owner asks for a payout, an admin approves and pays it outside the app. One wallet covers all modules of an owner
- **Reports, payments, reviews** (`reports.service.ts`) for admins. Reports hold no names of patients; every look at payments and reviews is in the audit log. Type check, lint and unit tests pass; the report queries ran on `infinity_dev`, and the pages were opened in a browser with stand-in answers. Not tried on a phone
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

- 2026-12-31, for shubhamjamliya: an admin can put a wide banner at the top of the first page (App Home Page: `banner`, `bannerHasWords`, `greeting` in the home settings). Without one, or when it does not load, the page shows the headline with the round picture as before. The seven demo doctors in `infinity_dev` now consult by video and audio, for the same fee as at the clinic (`seed-healthcare.ts`). Customers still see no online consultation until the Agora keys are saved. No migration. Not seen in a browser or on a phone.
- 2026-12-30, for shubhamjamliya: the money side of the admin panel: reports, payments and refunds, clinic settlements, withdrawal requests, coupons and reviews. Withdraw page in the Vendor app and coupons in the Customer app. Migration `20270114090000_healthcare_admin_money`, applied to `infinity_dev`. Run `npx prisma generate`.
- 2026-12-30, for shubhamjamliya: the demo doctors in `infinity_dev` have banners too (`seed-healthcare.ts`, Unsplash links that fit the specialty). It fills only empty ones.
- 2026-12-30, for shubhamjamliya: a doctor has a `banner`, a wide photo that the clinic uploads in the Vendor app beside the profile photo. The page of the doctor shows it at the top, or the photo of the clinic without one, with the profile photo at the right. Migration `20270112090000_healthcare_doctor_banner`: one new column with a default.
- 2026-12-30, for shubhamjamliya: Healthcare fits phones from 320 wide and larger letters (`useSmall` in the Customer app). Not seen on a tablet: the browser preview shows a phone.
- 2026-12-30, for shubhamjamliya: the demo doctors in `infinity_dev` have photos (`seed-healthcare.ts`, Unsplash links; masked or without a face). It fills only empty photos, so uploaded ones stay.
- 2026-12-30, for shubhamjamliya: the Vendor app shows a new booking over whatever page is open (`BookingPopup.tsx`, `AlertPopup.tsx`, `Slide.tsx`, `incoming.ts`), with the sound, slide to accept, and reject with a reason, like Beauty. "Reject" on the card over other apps opens it too. `GET /healthcare/partner/incoming` takes an optional `since`, and then also gives later bookings that a clinic confirmed by itself. The push itself was there already (`tell.ts`). The clinic has a blue home page with today's numbers (`Home.tsx`). In the Customer app every doctor has a round picture (`Face`): the photo that the clinic uploaded, or a drawing. The picture of an admin on the first page is cut into a circle. No migration. Not tried on a phone, and the push was not tried.
- 2026-12-30, for shubhamjamliya: Healthcare in the Customer app has a bar at the bottom: Home, Doctors, Care, Appointments, and Records when the server offers them (`Tabs` in `index.tsx`, `tabLists` in `model.ts`). The first page is shorter: 3 doctors, and the check-ups, clinics and promises are off by default (`firstOff` in the contract). An admin can switch them on under Home page. The look follows two pictures that Shubham sent: a pale blue page with a greeting, a headline whose last word is blue and a round picture (`picture` in the home settings, which an admin uploads; without it `doctor.webp`, an Unsplash photo without a face), a blue card to book, four white service cards with a `note` that an admin writes and the others behind View All, the next appointment, a slim emergency row, and doctor, service and clinic pages that open with a photo (`Top` in `Details.tsx`). The location opens the location page and the bell the notifications (`onLocation` and `onNotifications`, props in `App.tsx`). No migration and no new package. Seen in the browser preview, not on a phone.
- 2026-12-30, for shubhamjamliya: the migrations are applied to `infinity_dev`, after a copy of it. `src/scripts/seed-healthcare.ts` adds three demo clinics in Indore for the test vendor. A medical record no longer opens with a changed link (`readLink`): the first run of the integration tests on GitHub found it.
- 2026-12-30, for shubhamjamliya: blue look, a new first page with lists on a page of their own (`Home.tsx`, `Browse.tsx`, `cards.tsx`), and the admin pages Banners and App Home Page. No new migration, but it needs the table `health_settings` of the first one. Seen in the browser preview with stand-in answers only, not on a phone and not with a database.
- 2026-12-30, for shubhamjamliya: `main` merged into `feature/M06-healthcare`, and the branch merged into `main`. Not deployed. Healthcare stays hidden from customers in release builds.
- 2026-12-30, rituRajsinghchouhan: chat consultation (switched off with the medical records) and ambulances. New migration `20270111090000_healthcare_chat_ambulances`, not applied to any database. Run `npx prisma generate`.
- 2026-12-29, rituRajsinghchouhan: online consultation (Agora), care at home, check-up packages and medical records (switched off). New migration `20270110090000_healthcare_online_home_checkup_records`, not applied to any database. Run `npm install` in `backend` and both apps, `npx prisma generate`, and build the apps again.
- 2026-12-29, rituRajsinghchouhan: wrote the first release: API, Customer app, Vendor app and admin pages. New migration `20270109090000_healthcare`, not applied to any database. Run `npx prisma generate` after pulling.
- 2026-12-29, rituRajsinghchouhan: scope of the first release agreed and the open questions updated. Work is on `feature/M06-healthcare`.
- 2026-12-23, Ankit: created this file from the state of the code.

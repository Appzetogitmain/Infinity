# M07: Fitness & Sports

Folder: `fitness` · Reference: CAT-015 · Owner: Dev 4

**Roles:** Member/Customer, Trainer/Coach, Gym owner, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M07-F01 | Gym | Gym Membership, Day Pass | ☐ |
| M07-F02 | Personal Training | One-to-one Fitness Training | ☐ |
| M07-F03 | Yoga | Yoga Classes, Online Yoga | ☐ |
| M07-F04 | Zumba | Group Fitness Sessions | ☐ |
| M07-F05 | Swimming | Swimming Classes | ☐ |
| M07-F06 | Sports Coaching | Cricket, Football, Badminton | ☐ |
| M07-F07 | Fitness Classes | Aerobics, CrossFit, Pilates | ☐ |
| M07-F08 | Nutrition | Qualified Nutritionist Consultation | ☐ |
| M07-F09 | Weight Management | Fitness Programmes | ☐ |
| M07-F10 | Sports Academies | Academy Discovery and Enrollment | ☐ |
| M07-F11 | Sports Ground | Ground and Court Booking | ☐ |
| M07-F12 | Fitness Equipment | Equipment Rental and Purchase | ☐ |
| M07-F13 | Corporate Fitness | Workplace Wellness | ☐ |
| M07-F14 | Online Training | Live and Recorded Sessions | ☐ |
| M07-F15 | Fitness Assessment | Fitness Tests and Progress Tracking | ☐ |

## Main flow

Not given in the brief. Agree it with the PM before building.

## Suggested data

Gym, ClassSession, Capacity, Membership, DayPass, Trainer, Booking, VideoSession, FitnessAssessment, Nutritionist

## Technical notes

- Class capacity and waitlist logic per session.
- Membership plans with validity, freeze and renewal.
- Live and recorded online sessions need video hosting/streaming; decide build vs third-party.
- Nutrition advice must be given only by qualified nutritionists; add disclaimer UI.

## Revenue

Membership commissions, class booking fees, subscriptions, coaching commissions.

## Open questions

- Are gym memberships sold by us (payments) or only listed?
- Who owns progress/assessment data and is it shared with trainers?

## What is built

Release 1 of the PRD: F01 Gym, F03 Yoga (at a studio), F04 Zumba and F07 Fitness Classes. API under `/api/v1/fitness`, contracts in `shared/contracts/fitness`.

- **Two kinds of orders.** A booking (a class or a day pass) and a membership. Their flows are in `fitness.flow.ts`. The PRD's `payment_due` is left out, because we have no automatic payments: a renewal is a new membership that starts the day after.
- **Capacity.** `fitness_sessions.held` counts places that are booked, being paid or offered. It changes only while the class is locked, so the last place is sold once. Guests (at most 3) count too.
- **Waitlist.** A freed place is offered strictly in order, for 30 minutes. A group that does not fit is not jumped over.
- **Payment.** A place or a membership is held for 10 minutes. Money that arrives later goes to the customer's balance. All refunds go to the balance.
- **Cancelling a class or a day pass.** Everything back until 4 hours before the class, or before midnight at the start of the day of a pass. Nothing after that. When the venue cancels, always everything. When the trainer changed after the booking, everything until the class starts.
- **Memberships.** A freeze moves the last day by the same number of days and cancels the classes booked with it. After the first day the plan decides whether unused days are given back; the customer reads it before paying. The venue or an admin can always end one with the unused days given back.
- **Attendance.** The partner can mark someone present until the class is over, and as absent once entry closed, 10 minutes after the start. Whoever is still "confirmed" at the end becomes "no_show". A day pass can also be let in from the page "Day passes", without a code.
- **Closed days.** For repairs or a holiday. Classes and day passes on them are cancelled with all money back, and every membership lasts that many days longer, also a renewal that was already bought. A closed day never uses up a freeze day. Opening early takes the extra days back. Two closures of a venue never overlap.
- **Notifications.** To the customer: a place opened, the trainer changed, a booking or membership was cancelled by the venue, closed days, 2 hours before a class, and 7 and 1 days before a membership ends (from 9 in the morning). They are extra: nothing waits for them.
- **Web panel.** `/vendor` has the same login as the Vendor app, and its pages of release 1, services, bookings and reports.
- **Entry.** A 6-digit code from the customer's app, also as a QR code. It works once and for a minute, and is kept in Redis.
- **Earnings.** Classes and day passes count when used. A membership is earned month by month, so there is money if a venue closes. An admin pays by bank or UPI and writes it down.
- **Health.** The customer ticks a note before buying. No health answers are stored.
- **CrossFit** is set to "after an introduction only" by default. The venue can change it for each class.

### Release 2

F02 Personal Training, F05 Swimming, F06 Sports Coaching and F11 Sports Ground, and three parts of release 1 that were missing.

- **Courts and trainers** (`resources.service.ts`, `slots.ts`) are one table, `fitness_resources`, because both are booked by the hour. A booked hour becomes a class that is full from the start, so payment, refund, entry, rating and earnings are the same as for classes.
- **Never twice.** A class or a booked hour takes its trainer and its court in `fitness_resource_uses`, while they are locked. A half court is linked to the whole one: booking either blocks the other. The minutes to change over or to travel stay free.
- **Closing** a court, pool or trainer for some days cancels everything in it and pays everyone back. It does not move them to another day.
- **Trainers** wait for an admin, who checks the certificate and decides whether they may teach people under 18. A new name, certificate or skill is checked again.
- **Lessons** (swimming, cricket, football, badminton) have ages, and coaches with a number of learners each. Swimming also needs a lifeguard. A customer can book for someone else; for a child a guardian with a phone number is needed. Only the customer, the venue and admins see these details.
- **Online classes** have the link of a video call that the venue makes itself, for example with Google Meet. The app gives it only to those who booked, from 30 minutes before the class. We do not host or record video. The other open question, building our own video, stays for F14.
- **Every week:** a place that costs nothing, or that a membership pays for, can be booked for up to 8 more weeks. Paid places are booked one by one.
- **Upgrade:** the unused days of the running membership are taken off the price of a better plan, which starts today. The old one ends without a refund and its bookings move to the new one.

### Release 3

After the brief "Fitness & Sports, functional specification" of 2026-12-28.

- **Services.** The 16 services and what follows from them are in `shared/contracts/fitness/services.ts`. A venue chooses any of them; its type only suggests some. A service is sold only while it is on and approved (`services.service.ts`). The approval of a new gym answers its papers and all its services; one that is switched on later waits for an answer of its own. Switching it off stops new sales and deletes nothing. `dashboardFor` makes the tabs, cards, actions and menu from the services and the role, for every app.
- **Roles.** Owner, manager, reception, trainer and accountant (`staff.service.ts`). Every partner route says what it needs, and the server checks it. A trainer sees only their own classes and clients.
- **Packages.** An offer is one session, a package, a pack of classes or a trial. A bought package is an order with sessions left (`credits.ts`): a booking takes one, and a cancellation gives it back exactly when money would have come back. The venue earns it session by session.
- **Batches.** One order takes a place on every date. The dates are classes that nobody can book alone. A cancelled date pays back its share.
- **Appointments.** Coaching, weight management, assessments and home training are hours of a trainer who has that skill. An offer can need an answer first (`requested`, 24 hours). A home visit has an address within the travel distance, a travel fee, a journey, and starts with the entry code.
- **Moving a booking.** To another time at the same price, while cancelling is still free. The new place is taken before the old one is given up.
- **Rules of a plan.** Visits a day (1 by default) and in all, hours, included services, training sessions, most members, gym times and other branches. A membership keeps the rules it was sold with.
- **At the desk.** Cash or the venue's own UPI, with `paymentStatus` "offline". It is in reports and never in a payout, and nothing goes to the customer's balance. The customer is found by phone, so it is there when they log in.
- **Coupons.** One of a venue lowers what the venue gets. One of an admin is paid by Infinity. Each customer uses one once.
- **Progress.** Goals and body values belong to the customer. Trainers of a venue read and add only while the customer shares, and each look is in the audit log. No photos.

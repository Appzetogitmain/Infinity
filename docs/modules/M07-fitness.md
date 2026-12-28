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
- **Web panel.** `/vendor` does the same as the Vendor app, with the same login.
- **Entry.** A 6-digit code from the customer's app, also as a QR code. It works once and for a minute, and is kept in Redis.
- **Earnings.** Classes and day passes count when used. A membership is earned month by month, so there is money if a venue closes. An admin pays by bank or UPI and writes it down.
- **Health.** The customer ticks a note before buying. No health answers are stored.
- **CrossFit** is set to "after an introduction only" by default. The venue can change it for each class.

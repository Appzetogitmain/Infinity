# M11: Beauty, Salon & Spa

Folder: `beauty` · Reference: CAT-016 · Owner: Dev 4

**Roles:** Customer, Salon owner, Stylist/therapist, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M11-F01 | Hair Services | Haircut, Styling, Hair Colour | ☐ |
| M11-F02 | Skin Care | Facial, Cleanup, Skin Treatments | ☐ |
| M11-F03 | Makeup | Bridal, Party, Professional Makeup | ☐ |
| M11-F04 | Salon | Men's and Women's Salon | ☐ |
| M11-F05 | Spa | Body Spa, Relaxation Treatments | ☐ |
| M11-F06 | Nail Care | Manicure, Pedicure, Nail Art | ☐ |
| M11-F07 | Grooming | Beard Styling, Shaving | ☐ |
| M11-F08 | Bridal Packages | Wedding Makeup and Grooming | ☐ |
| M11-F09 | Home Beauty | At-home Salon Services | ☐ |
| M11-F10 | Hair Treatment | Hair Spa, Hair Care | ☐ |
| M11-F11 | Wellness | Beauty and Relaxation Packages | ☐ |
| M11-F12 | Beauty Products | Cosmetics and Skincare Retail | ☐ |
| M11-F13 | Laser Services | Qualified Clinic-based Treatments | ☐ |
| M11-F14 | Beauty Academy | Professional Beauty Training | ☐ |
| M11-F15 | Membership | Salon Packages and Monthly Plans | ☐ |

## Main flow

Not given in the brief. Agree it with the PM before building.

## Suggested data

Salon, Staff, Service, Package, Membership, Appointment, StaffAvailability, Product, Wallet

## Technical notes

- Staff-level availability and service duration (multi-service bookings).
- Packages and memberships need a wallet or credit balance with expiry rules.
- Laser and clinic treatments need licensing/qualification fields on the provider profile.
- Bridal packages usually need advance payment and date lock.

## Revenue

Appointment commission, partner subscriptions, product sales commission, membership.

## Open questions

- Are packages prepaid with refund rules?
- Home beauty: is travel charge part of the service price?

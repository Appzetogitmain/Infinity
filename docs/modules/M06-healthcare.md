# M06: Healthcare & Medical

Folder: `healthcare` · Reference: CAT-014 · Owner: Dev 4

**Roles:** Patient, Doctor/clinic, Hospital admin, Compliance admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M06-F01 | Doctor Discovery | General Physician, Specialist | ☐ |
| M06-F02 | Hospital Discovery | Multispecialty, Specialty Hospitals | ☐ |
| M06-F03 | Online Consultation | Video, Audio, Chat Consultation | ☐ |
| M06-F04 | Clinic Booking | Appointment Booking | ☐ |
| M06-F05 | Home Healthcare | Nurse, Attendant, Patient Care | ☐ |
| M06-F06 | Physiotherapy | Home and Clinic Physiotherapy | ☐ |
| M06-F07 | Dental Care | Dentist, Dental Clinics | ☐ |
| M06-F08 | Eye Care | Eye Examination, Optical Clinics | ☐ |
| M06-F09 | Women's Healthcare | Gynaecology, Maternity Care | ☐ |
| M06-F10 | Child Healthcare | Paediatrician Discovery | ☐ |
| M06-F11 | Elderly Care | Senior Medical Support | ☐ |
| M06-F12 | Mental Wellness | Qualified Counsellor Discovery | ☐ |
| M06-F13 | Medical Records | Digital Health Record Management | ☐ |
| M06-F14 | Ambulance Discovery | Emergency Ambulance Coordination | ☐ |
| M06-F15 | Preventive Healthcare | Health Check-up Packages | ☐ |

## Main flow

Location → Specialty → Doctor/Hospital → Appointment → Confirmation → Consultation → Payment → Feedback

## Suggested data

Doctor, Specialty, Clinic, Hospital, Slot, Appointment, Consultation, MedicalRecord, Consent, Prescription

## Technical notes

- Clinical services only by registered professionals: verify doctor registration before listing.
- Emergency care must not depend on app availability: show emergency numbers and ambulance coordination, with offline fallback info.
- Medical records are sensitive personal data: encryption at rest, access logs, explicit consent. Confirm applicable Indian data-protection requirements (DPDP Act 2023) with legal.
- Video/audio consult needs secure real-time media and recording policy.

## Revenue

Appointment facilitation fees, subscriptions, hospital partnerships and permitted advertising.

## Open questions

- Are prescriptions and records stored by us or only linked from partner systems?
- Which medical features are in scope for MVP? (Suggest discovery + appointment booking only)
- Compliance sign-off owner and timeline?

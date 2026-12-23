# M05: Repairs & Maintenance

Folder: `repairs` · Reference: CAT-006 · Owner: Head

**Roles:** Customer, Repair technician/shop, Parts coordinator, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M05-F01 | Mobile Repair | Screen, Battery, Charging Port | ☐ |
| M05-F02 | Laptop Repair | Hardware, Software, Keyboard | ☐ |
| M05-F03 | Computer Repair | Desktop, Hardware, Networking | ☐ |
| M05-F04 | Television Repair | LED, Smart TV, Display | ☐ |
| M05-F05 | Refrigerator Repair | Cooling, Compressor, Gas | ☐ |
| M05-F06 | Washing Machine | Motor, Drum, Installation | ☐ |
| M05-F07 | AC Repair | Gas Refill, Compressor, PCB | ☐ |
| M05-F08 | Electrical Repair | Wiring, Short Circuit, MCB | ☐ |
| M05-F09 | Plumbing Repair | Leakage, Drainage, Pipe | ☐ |
| M05-F10 | Vehicle Repair | Car, Bike, Scooter | ☐ |
| M05-F11 | Tyre Services | Puncture, Replacement, Alignment | ☐ |
| M05-F12 | Furniture Repair | Sofa, Chair, Bed, Table | ☐ |
| M05-F13 | Generator Repair | Generator Maintenance | ☐ |
| M05-F14 | Industrial Repair | Machinery, Equipment | ☐ |
| M05-F15 | Annual Maintenance | AMC, Preventive Maintenance, Emergency Repair | ☐ |

## Main flow

Not given in the brief. Agree it with the PM before building.

## Suggested data

RepairRequest, JobCard, Device/Asset, Diagnosis, Part, PartsOrder, Quote, Warranty, AMCContract

## Technical notes

- Job card lifecycle (diagnosed, quote approved, parts ordered, repaired, delivered) must be auditable.
- Spare-parts commission needs parts catalog and pricing per shop.
- Warranty tracking per asset/serial number.

## Revenue

Service commission, inspection charges, AMC subscriptions, spare-parts commissions.

## Open questions

- Is the diagnostic/inspection charge refundable on approval of repair?
- Do we track the customer device by IMEI/serial number?

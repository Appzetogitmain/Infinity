# M04: Home Service

Folder: `home-services` · Reference: CAT-005 · Owner: Head

**Roles:** Customer, Service professional, Admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M04-F01 | Home Cleaning | Regular Cleaning, Deep Cleaning | ☐ |
| M04-F02 | Kitchen Cleaning | Chimney, Gas Stove, Kitchen Deep Cleaning | ☐ |
| M04-F03 | Bathroom Cleaning | Toilet, Tiles, Sanitation | ☐ |
| M04-F04 | Pest Control | Cockroach, Termite, Mosquito Control | ☐ |
| M04-F05 | Plumbing | Tap Repair, Pipe Leakage, Drain Cleaning | ☐ |
| M04-F06 | Electrical | Wiring, Switches, Fans, Lighting | ☐ |
| M04-F07 | Carpentry | Furniture Repair, Door, Wardrobe | ☐ |
| M04-F08 | Painting | Interior, Exterior, Waterproof Painting | ☐ |
| M04-F09 | AC Services | Installation, Cleaning, Servicing | ☐ |
| M04-F10 | Appliance Services | Washing Machine, Refrigerator, Microwave | ☐ |
| M04-F11 | Home Sanitization | Disinfection, Sanitization | ☐ |
| M04-F12 | Gardening | Garden Maintenance, Lawn Care | ☐ |
| M04-F13 | Water Tank | Cleaning and Maintenance | ☐ |
| M04-F14 | Home Shifting Support | Packing, Unpacking, Arrangement | ☐ |
| M04-F15 | Home Inspection | Property Condition Inspection | ☐ |

## Main flow

Service Selection → Property Details → Appointment → Professional Assignment → Service Completion → Payment → Rating

## Suggested data

ServiceCategory, Service, Professional, Availability, Booking, PropertyDetail, Review, AMCContract

## Technical notes

- Professional scheduling needs a calendar/availability engine with travel-time buffers.
- Annual maintenance contracts (AMC) are recurring: plan renewal and reminders.
- Home inspection needs photo/report upload with storage limits.

## Revenue

Booking commission, service fees, annual maintenance contracts.

## Open questions

- Are professionals employees or independent partners (affects payouts and onboarding)?
- Quote-based services (painting, shifting): is there an estimate flow?

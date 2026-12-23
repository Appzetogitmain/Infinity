# M01: Mobility & Transport

Folder: `mobility` · Reference: CAT-001 · Owner: Dev 2

**Roles:** Rider, Driver/Fleet partner, Corporate admin, Ops admin

## Features

| ID | Feature | Services | Done |
|---|---|---|---|
| M01-F01 | Cab Booking | Mini Cab, Sedan, SUV, Premium Cab, Luxury Cab | ☐ |
| M01-F02 | Bike Taxi | Bike Ride, Electric Bike Ride, Bike Pooling | ☐ |
| M01-F03 | Auto Rickshaw | Local Auto, Shared Auto, Scheduled Auto | ☐ |
| M01-F04 | Car Rental | Self-drive, Chauffeur-driven, Hourly Rental, Daily Rental | ☐ |
| M01-F05 | Outstation | One-way, Round Trip, Multi-city Travel | ☐ |
| M01-F06 | Airport Transfer | Airport Pickup, Airport Drop, Railway Station Transfer | ☐ |
| M01-F07 | Bus Booking | City Bus, Private Bus, Sleeper Bus, AC Bus | ☐ |
| M01-F08 | Train Travel | Train Search, Availability, Ticket Booking through authorized integration | ☐ |
| M01-F09 | Employee Transport | Corporate Cabs, Employee Pickup and Drop | ☐ |
| M01-F10 | School Transport | School Bus, Student Pickup and Drop | ☐ |
| M01-F11 | Luxury Mobility | Premium Cars, Wedding Cars, Chauffeur Services | ☐ |
| M01-F12 | Fleet Management | Fleet Booking, Fleet Tracking, Corporate Fleet | ☐ |
| M01-F13 | Special Mobility | Wheelchair-accessible Transport, Senior Citizen Transport | ☐ |

## Main flow

Pickup → Destination → Date/Time → Vehicle Selection → Fare → Payment → Driver Assignment → Live Tracking → Trip Completion

## Suggested data

Ride, RideRequest, Vehicle, Driver, Fleet, Fare, Trip, LocationPing, Payment, Rating

## Technical notes

- Live tracking needs location pings and a real-time channel (WebSocket or push fallback).
- Pooling and scheduled auto need a matching engine; define matching rules before estimating.
- Train booking only through an authorized integration; no direct scraping of railway sites.
- Wheelchair and senior-citizen transport needs vehicle accessibility attributes in the vehicle model.

## Revenue

Booking commission, platform fee, corporate contracts, fleet subscriptions.

## Open questions

- Who owns fare/pricing rules (base fare, surge, outstation per-km)?
- Driver KYC, licence and vehicle document verification: in-house or vendor?
- Which mobility sub-categories are in MVP (suggest Mini Cab + Bike + Auto first)?

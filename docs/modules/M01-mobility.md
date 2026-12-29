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

## What is built

The features above stay unchecked until the first version is reviewed, tested on phones and running on the server. It covers:

- **Rides:** now or later, up to 3 stops, with every vehicle type an admin adds. Part of F01, F02, F03 and F06 (airport fee for a zone).
- **Outstation:** one-way and round trip. Part of F05.
- **Self-drive rental:** from a store, with an advance, and price requests to our team. Part of F04.
- **Parcels:** sender, receiver, weight and a delivery code
- **Prices:** set by admins for each city or zone, with busy times, promo codes, waiting, cancellation fees and our share. The server measures the distance and calculates the price; the app never sends one.
- **Finding a driver:** the nearest approved drivers are asked in rounds. The customer can move the price within the range an admin sets, offer more or take another vehicle, and a driver can ask for more.
- **Trip:** the road on the map, a code to start, a code to deliver a parcel, chat, a link to follow the ride, emergency alert, tip and rating
- **Money:** cash, Razorpay or the balance. A captain who holds more cash than the limit in Global > Captain Wallet gets no new rides.

Not built: pooling and shared auto, chauffeur rental, multi-city trips, bus, train, employee and school transport, fleets and accessible vehicles.

Contracts are in `shared/contracts/mobility`. The apps ask the server every few seconds; there is no WebSocket. New requests also go to drivers' phones by Firebase push, and a second push takes the card away when the ride is taken or cancelled. Customers get no push yet.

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

All answered. See [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md#m01-mobility--transport).

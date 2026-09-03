# LEGAL

## The Act 715 position (read this before touching the carpool code)

Malaysia's **Land Public Transport Act 2010 (Act 715)**, as amended (2017 amendments brought
e-hailing intermediaries into scope), requires an **Intermediation Business Licence** for
*"facilitating arrangements, bookings or transactions for the provision of a public service
vehicle service, whether for any valuable consideration or otherwise."*

Sampai's carpool feature is designed to stay **outside** that definition, and this is an
**architectural rule, not a product preference**:

1. **Sampai never books a ride.** The "book your Grab" prompt after a room confirms departure
   is text (and at most a deep link that opens the Grab app); the booking happens entirely in
   the licensed e-hailing platform, by the users, under that platform's own licence.
2. **Sampai never handles money.** No payments, no fare collection, no escrow, no split-payment
   processing. The fare split shown is arithmetic (RM18 ÷ 4), labelled DERIVED; users settle
   between themselves or inside the e-hailing app.
3. **Sampai takes no fee** — from riders, drivers, or platforms.
4. **Sampai has no driver side.** No driver accounts, no vehicle records, no driver matching.
   Nobody in this system provides transport; four stranded commuters jointly become an ordinary
   e-hailing customer.

What remains is a **social matching and chat layer** — closer to a group chat with a matchmaking
step than to an intermediary. The same logic is why a WhatsApp group of colleagues splitting a
Grab does not need a licence.

**Enforcement rule for future work:** any proposed feature that would touch a booking, a
payment, a fee, or a driver-side concept must be rejected, or this analysis redone by a lawyer
first. Code review should treat a `payment`/`booking`/`driver` identifier in the carpool module
as a defect.

Context: Grab launched **Group Ride** (8 May 2026, nationwide) — AI trip sequencing and fare
splitting for people who already know each other, inside the licensed platform. Sampai's
distinct contribution is **matching strangers during a disruption**, before any booking exists.

## Not legal advice

This document records the design rationale of a research prototype. It is not legal advice, and
a production deployment should obtain a formal opinion on Act 715, the Road Transport Act 1987,
and APAD guidance beforehand.

## Data licences

- GTFS Static (Prasarana) and `ridership_headline` / `ridership_od_rapidrail_daily`
  (data.gov.my): **CC BY 4.0** — attributed in-app on the Why screen.
- Third-party figures (MKBF, ministerial statements, Cilisos count, survey results) are quoted
  with citation for research/commentary.

# PRIVACY

Personal data here is governed by Malaysia's **Personal Data Protection Act 2010**, as amended
by the **PDPA (Amendment) Act 2024** (phased in through 2025: mandatory breach notification,
data portability, DPO thresholds — verify current obligations before any production use; this
document is a design record, not a compliance opinion).

## What is collected, at which tier, and why

### Tier 0 — everyone (viewing, reporting). No account.
| Data | Why | Retention |
|---|---|---|
| Random device UUID (localStorage, not a fingerprint) | de-duplicate reports, rate-limit abuse | stripped from reports after **90 days** (code: `lib/retention.ts`) |
| Station you pick when reporting | a report is meaningless without it | kept (with line + timestamp) as the research dataset — holds no personal data once the device link ages off |
| Server-side timestamp | clustering needs time; client clocks can't be trusted | with the report |

**Precise coordinates are never stored, transmitted, or logged.** The "nearest station" button
does one foreground geolocation read, resolves it to a station **on your phone**, sends only
the station ID, and discards the coordinates. There is no background location tracking.

### Tier 1 — required only to enter carpool
| Data | Why | Handling |
|---|---|---|
| Full legal name | accountability when strangers share a car — a harassment report or police request must have something real behind it | stored; **never shown to any other user, on any screen, ever**; deleted on account deletion |
| Display name | what the room sees | defaults to "First L.", user-editable |
| Phone (OTP-verified) | the single best anti-abuse signal; fallback channel for a confirmed room | revealed only to members of your room, only after departure is confirmed |
| Gender (self-declared) | women-only rooms cannot exist without it | required for carpool only — never to view status or file a report |
| Avatar (emoji) | recognising each other | no photo uploads in this prototype |

### Tier 2 — optional, skippable, improves matching
Home/work **area (district only — never an address)**, usual lines, commute windows,
employer/campus, language, walking radius. Each field's purpose is stated at the point of
collection.

### Tier 3 — derived, never asked
Habitual line/station/hour (from your activity), reporter reliability, carpool completion rate,
peer rating. Shown to you in Profile; computed only while the "commute history" consent is on.

## The disclosure ladder
1. Browsing rooms → display name + destination **area** only
2. Same room → display name, avatar, verified-phone badge, rating
3. Departure confirmed → phone numbers, within the room only
4. **Full legal name → nobody, ever.**

## Consent
Three separate opt-ins (profile-for-matching, location lookup, commute history), each
independently revocable in Profile. Declining any of them leaves a fully usable app.

## Retention — enforced in code, not in this document
- Room membership: purged **24 h after the room closes** (there is no in-app chat to retain)
- Rooms expire at **90 minutes**
- Device ID on reports: nulled after **90 days**
- OTP codes: 10 minutes
- Full name/phone/profile: until account deletion
(All in `lib/retention.ts`, swept continuously.)

## Your rights — working buttons, not a mailto link
- **Download my data**: Profile → exports everything held about your device and account as JSON.
- **Delete my account**: Profile → deletes name, phone, gender, profile, room history, consents,
  device stats; past delay reports are anonymised (station + line + time kept, link to you
  removed) — stated at the point of deletion.

## Never
No sale, sharing, or export of any personal data, to anyone, for any purpose. No IC/MyKad
numbers. No background location. No ad IDs or fingerprinting. No personal data in logs.

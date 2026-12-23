# The Pampered Soul — business desk

Confidential. Diaz Ventures LLC · Stemworks LLC · 2026.

The Pampered Soul desk is a **spa business management dashboard**. Ticketed events are part of that business. They are not the whole product.

Tenant: `pampered_soul`. Database venture key: `pampered_events` (kept for stable prefixes and existing rows). Display name: **The Pampered Soul**.

## What the desk covers

| Area | What the owner does | Routes |
| --- | --- | --- |
| Today | See open invites, upcoming bookings, and shortcuts | `/thepamperedsoul` |
| Events | Create and publish ticketed invites | `/thepamperedsoul/events`, `/thepamperedsoul/new`, `/thepamperedsoul/[slug]` |
| Schedule | Month view of invites, spa bookings, and guests | `/thepamperedsoul/calendar` |
| Spa services | Individual appointments booked by clients or staff | `/thepamperedsoul/bookings`, public `/book`, manage `/book/manage` |
| Day sheet | One-day book grouped by therapist | `/thepamperedsoul/daysheet` |
| Therapists | Provider roster and weekly open hours | `/thepamperedsoul/providers` |
| Spa clients | Preferences, staff notes, appointment history | `/thepamperedsoul/clients` |
| Gift cards | Sell gift cards and vouchers at the desk, look up balances, void, refund | `/thepamperedsoul/gift-cards`, public `/gift` |
| Guests | Check-in for ticketed nights, one event at a time (`?event={slug}`) | `/thepamperedsoul/guests` |
| CRM | Consented marketing contacts only | `/thepamperedsoul/crm` |
| Scorecard | Spa appointment financials plus ticket revenue / consent (`?event={slug}`) | `/thepamperedsoul/scorecard` |
| Appearance | Owner-only guest look for invites, booking, and services | `/thepamperedsoul/appearance` |
| Dashboard | Founder board for this tenant | `/dashboard?tenant=pampered_soul` |

Guest surfaces stay chrome-free:

| Surface | Route |
| --- | --- |
| Ticket checkout | `/e/{slug}` |
| Book one spa service | `/book` |
| Buy a gift card or voucher, check a balance | `/gift` |

## How this differs from “events only”

- Owners land on a **business hub**, not only an invite list.
- Spa bookings and calendar sit beside invites.
- CRM and scorecard are spa-business tools that also serve event nights.
- The founder dashboard shows Pampered Soul as its own tenant, never mixed into Luminary or Diaz Ventures totals.

## Guest appearance

The owner sets the guest-facing look at `/thepamperedsoul/appearance`. It is stored in `VentureAppearance` (one row per venture) and applies to `/e/{slug}`, the owner invite preview, `/book`, and `/book?loop=1`. The owner desk keeps the Stemworks shell.

| Setting | Applies to |
| --- | --- |
| Brand name, tagline, logo link | Booking page header; default host name on new events |
| Brand color | Buttons and selected tickets/services; background of the "Brand night" surface |
| Accent color | Small labels and the background glow |
| Headline font | Invite and booking headings |
| Invite background / Booking background | Chosen separately: Brand night, Warm spa, or Daylight |
| Booking headline and intro | `/book` |
| Service icons, service descriptions | Service list on `/book`; treatments on invites |

- Theme math lives in `apps/web/lib/experiences/appearance-theme.ts` (pure, client-safe); persistence in `appearance.ts`.
- `SpaGuestTheme` scopes the look with `--ps-*` CSS variables. Forms fall back to the original slate colors outside a theme.
- Text colors are derived from the background, so any owner-picked color keeps WCAG AA contrast. Pale brand colors are deepened for night backgrounds and buttons.
- "Reset to default" deletes the row and restores the original dark invite and warm booking page.
- `PATCH` and `DELETE /api/experiences/appearance` require a signed-in owner.

## Service booking rules

- Dates before today (business time, America/New_York) are rejected.
- The same client email cannot hold two active bookings at one date and time.
- Overlaps are checked per therapist; two therapists may share a clock slot.
- Named therapists must book inside their weekly hours (`/thepamperedsoul/providers`).
- Staff cancel from `/thepamperedsoul/bookings` or the client manage link; cancelled bookings leave the active list and calendar.

## Gift cards and vouchers

A **gift card** holds a dollar balance and can be spent across several visits. A **gift voucher** is good for one named service, covers it in full even if the menu price changes later, and is used once. Day-locked specials cannot be sold as vouchers.

- Guests buy at `/gift` with the spa's Stripe account, or staff issue one at `/thepamperedsoul/gift-cards` after taking cash or a terminal payment. Owners and managers can also issue complimentary gifts.
- Guests redeem by entering the code on `/book`; any amount a gift card does not cover is charged to a card in the same booking. Staff redeem from the appointment in `/thepamperedsoul/bookings` with **Gift card / voucher**.
- Gifts are spa-only. They do not pay for event tickets on `/e/{slug}`.
- Paid gifts never expire and carry no fees. Only complimentary gifts may have a "valid through" date.
- The full code is shown once, at purchase or issue, and only its hash and last four characters are stored. If a code is lost, staff issue a new code from the gift's row; the old code stops working.
- Every change to a balance is a row in the gift's history (`GiftCardEntry`), so the balance always equals the sum of its history.
- Refunding or cancelling-then-refunding an appointment returns gift money to the gift, never to a card. Cancelling alone does not return it; use **Refund** on the cancelled appointment.
- Voiding, refunding a purchase, converting a voucher to a gift card of the same value, and returning a stranded redemption require an owner or manager. The staff gift routes always require a spa desk login, including in demo mode.
- The scorecard shows gifts sold, unredeemed balance, and how much of collected revenue was paid with gifts.

## MassageBook replacement

Commercial cutover plan (readiness Dec 11, launch Dec 12, 2026): [../team/pampered-soul-massagebook-launch.md](../team/pampered-soul-massagebook-launch.md). Deadline prep (walkthrough agenda, gap matrix, Dec 1 decision pack): [../team/pampered-soul-deadline-prep.md](../team/pampered-soul-deadline-prep.md). That schedule is conditional on the Nov 30 walkthrough and Dec 1 gap assessment. MassageBook stays active until required workflows are accepted and data is reconciled.

## Related docs

- Teammate map of all ventures: [ventures.md](ventures.md)
- Invite creator vs guest invite: [invite-page.md](invite-page.md)
- Consent and CRM rules: [experiences-crm.md](experiences-crm.md)
- MassageBook replacement & launch timeline: [../team/pampered-soul-massagebook-launch.md](../team/pampered-soul-massagebook-launch.md)

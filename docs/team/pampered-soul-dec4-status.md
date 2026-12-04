# Pampered Soul — Dec 4 status & Dec 7–12 runbook

Confidential. Diaz Ventures LLC · Stemworks LLC · 2026.

Parent plan: [pampered-soul-massagebook-launch.md](pampered-soul-massagebook-launch.md) · Prep pack: [pampered-soul-deadline-prep.md](pampered-soul-deadline-prep.md).

| As of | Window closing | Next hard gate | Target readiness | Commercial launch |
| --- | --- | --- | --- | --- |
| **Fri Dec 4, 2026** | Dec 1–4 parallel build | **Dec 7–8** integration / QA | Fri Dec 11, 2026 | Sat Dec 12, 2026 |

## Goal (unchanged)

Replace the MassageBook workflows The Pampered Soul actually uses. MassageBook stays live until sponsor sign-off on Dec 11. Dual-run is a bridge, not the end state.

## Dec 4 checkpoint — what shipped on `main`

Merged via PR #5 (and follow-ons on this branch):

| Workflow | Status |
| --- | --- |
| Public book + pay (Stripe/demo) | Done |
| Staff book / reschedule / cancel / complete / no-show | Done |
| Overlap checks | Done |
| Client files (`/thepamperedsoul/clients`) | Done |
| Deposit / balance / refund (cash or card) | Done |
| Spa scorecard + CSV export | Done |
| MassageBook CSV import + template | Done |
| Spa cents on founder dashboard | Done |
| Client self-serve manage (code link) | This branch |
| Day sheet for a business date | This branch |
| Throwback Thursday day rule | This branch |
| Therapist roster + weekly hours | This branch |
| Per-therapist overlap checks | This branch |
| Throwback Thursday date-aware menu | This branch |
| Calendar chips show therapist | This branch |

**Out of scope this branch:** email/SMS confirmations and reminders (deferred).

## Still required before a full Dec 11 cutover

Fill “owner” after Dec 1 notes; blank = still open.

| Must close or explicitly defer | Owner | Notes |
| --- | --- | --- |
| Email/SMS confirmations & reminders | | Deferred — do not build in this pass |
| Provider calendars / hours / rooms / buffers | | Roster + weekly hours shipped; rooms/buffers still open |
| Staff-editable service menu | | Still `spa-menu.ts` |
| Production auth + API permissions | | Demo session only |
| Production Postgres + backup/restore rehearsal | | SQLite local; Supabase wired |
| Real MassageBook export sample reconciled | | Template import only until sample arrives |
| Stripe live merchant approval | | Test key path documented |
| Tabatha Dec 10 rehearsal contact | Nolan | |
| Named Dec 12 support | | |

## Dec 1 decision (record here if not already written)

| Question | Answer |
| --- | --- |
| Launch posture | Full cutover Dec 11 / Limited dual-run / Slip — **circle one** |
| Must-replace list frozen? | Y / N |
| Export access + sample? | Y / N / Blocked: ___ |
| Reconciliation owner | |
| Payment merchant status | Demo only / Test Stripe / Live pending |

If Dec 1 was skipped or incomplete: treat posture as **limited dual-run** until Nolan fills the table. Do not shut off MassageBook.

## Dec 7–8 — integration & QA script

Owners: Nolan (acceptance), Ryan (UI), Henry (API/payments), Esmir (dashboard/scorecard).

1. Staff: book walk-in → reschedule → deposit → complete → refund path.
2. Public: `/book` pay with test card → open `/book/manage` with confirmation code → reschedule → cancel.
3. Import template CSV → day sheet for that date → export CSV → scorecard collected/outstanding move.
4. Dashboard `?tenant=pampered_soul` shows spa collected + unpaid attention.
5. Throwback Thursday rejected on a non-Thursday date.
6. Therapists page: edit hours → staff book respects open times; two therapists can share a clock slot; same therapist cannot.
7. Log defects; retest fixes same day.

## Dec 9 — go / no-go freeze

Proceed only if:

- [ ] Every Must-replace acceptance criterion passes (or explicitly dual-run)
- [ ] Payment path agreed (demo/test/live)
- [ ] Migration counts plan written (even if “future-only, zero history”)
- [ ] Critical defects closed
- [ ] Rollback named: “keep MassageBook; Stemworks read-only / booking off”
- [ ] Sponsor notified of posture

## Dec 10 — Tabatha rehearsal

- Confirm cutover window (America/New_York)
- Dry-run export → import on a copy
- Restore/rollback verbal walkthrough
- Monitoring: who watches Vercel + Stripe + bookings Dec 12

## Dec 11–12

- Final export → import → reconcile counts
- Verify `/book`, bookings board, payments, day sheet
- Sponsor sign-off
- Dec 12: named support; monitor errors; Rise Local remains a separate thread

## Team actions this weekend / Mon Dec 7

| Owner | Action |
| --- | --- |
| **Nolan** | Fill Dec 1 table above; confirm Tabatha Dec 10 slot; own QA script |
| **Henry** | Stripe test key on shared env if not set; import any real export sample; auth/Postgres plan for after freeze if deferred |
| **Ryan** | UI pass on manage link + day sheet; peer-review Henry |
| **Esmir** | Scorecard/dashboard sanity with fixture appointments |
| **All** | Start Dec 7 QA from the script; no new scope without Nolan |

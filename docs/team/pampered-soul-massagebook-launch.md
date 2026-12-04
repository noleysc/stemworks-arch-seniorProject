# The Pampered Soul — MassageBook replacement & commercial launch

Confidential. Diaz Ventures LLC · Stemworks LLC · 2026.

| Milestone | Date |
| --- | --- |
| Target readiness | Friday, December 11, 2026 |
| Commercial launch | Saturday, December 12, 2026 |

## Planning status

This is a **proposed, conditional** schedule. The goal is to **replace** the MassageBook workflows The Pampered Soul actually uses — not every MassageBook feature in the abstract.

Scope for the December 11 cutover is decided on December 1 after the walkthrough and gap assessment. Keep MassageBook active until required workflows are accepted and the necessary data has been migrated and reconciled. Dual-run is a bridge until cutover, not the end state.

**As of Fri Dec 4, 2026:** Dec 1–4 build window closes; next hard gate is **Dec 7–8** QA. Live status + runbook: [pampered-soul-dec4-status.md](pampered-soul-dec4-status.md). Prep pack: [pampered-soul-deadline-prep.md](pampered-soul-deadline-prep.md).

Email/SMS confirmations and reminders are **deferred** (not in the current build pass).

Related desk contract: [../architecture/pampered-soul.md](../architecture/pampered-soul.md).

## Timeline

| Window | Focus | Status (Dec 4) | Outcome |
| --- | --- | --- | --- |
| **Nov 30** | MassageBook walkthrough and requirements | Due / record in prep pack | Team meeting decides required features and acceptance criteria. |
| **Dec 1** | Gap assessment and feasibility decision | Due / fill Dec 1 table in dec4 status | Scope Dec 11: full cutover, limited dual-run, or slip. |
| **Dec 1–4** | Parallel development and migration rehearsal | **In progress → closing** | Scheduling, clients, payments, import, day sheet, client manage link; auth/Postgres still open. |
| **Dec 7–8** | Integration, QA, and sponsor testing | **Next** | E2E staff + customer workflows; fix defects. |
| **Dec 9** | Go / no-go review | Upcoming | Freeze only if launch criteria satisfied. |
| **Dec 10** | Deployment rehearsal and staff training | Upcoming | Tabatha: migration, restore, rollback, monitoring. |
| **Dec 11** | Cutover and sign-off | Target | Final export, migrate, reconcile, sponsor sign-off, rollback point. |
| **Dec 12** | Commercial launch and support | Target | Monitor bookings/payments; named support; Rise Local separate. |

## MassageBook walkthrough checklist (Nov 30)

Document only what staff actually use day to day:

- Booking, rescheduling, cancellation, checkout, and any other appointment workflows in use.
- Staff calendars, availability, services, pricing, and business rules.
- Client information, preferences, appointment history, and records to migrate.
- Payment methods, deposits, refunds, reconciliation, and the requested payment portal.
- Customer confirmations, reminders, communications, reports, and exports.
- Any other integrations or day-to-day functions staff rely on.

Capture acceptance criteria for each confirmed workflow before Dec 1 scoping.

## Dependencies and launch requirements

- Confirm MassageBook export access, migration scope, record counts, reconciliation ownership, and a final cutover window.
- Confirm payment provider and merchant approvals; complete production payment and compliance review.
- Establish real user authentication, server-enforced permissions, a production database, monitoring, and tested backup and restore.
- Assign development, QA, deployment, and support owners.
- Obtain sponsor sign-off after all required replacement workflows pass and critical defects are resolved.

## Contingency

Keep MassageBook active until required workflows are accepted and the necessary data has been migrated and reconciled.

If the **December 1** assessment or **December 9** review shows the deadline is not safe or feasible, notify the sponsor immediately and agree on either:

1. A revised cutover date, or
2. A clearly defined limited launch that runs alongside MassageBook.

Do not take a full cutover without sponsor sign-off.

## Current Stemworks baseline (for Dec 1 gap assessment)

Snapshot of what the Pampered Soul desk already covers in-repo. Use this as the starting point when comparing against the Nov 30 MassageBook notes — not as a claim that replacement is complete.

| Area | In Stemworks today | Likely gap vs MassageBook |
| --- | --- | --- |
| Spa services & pricing | Hardcoded live menu in `apps/web/lib/experiences/spa-menu.ts` | Staff-editable services, specials, and business rules |
| Client booking | Public `/book` + staff book form; per-therapist overlap; `/book/manage` by confirmation code | Public provider pick + live slot filter polish |
| Owner schedule | Bookings board; calendar; day sheet; **therapist roster + weekly hours** | Rooms / buffers; richer provider calendars |
| Clients / CRM | `/thepamperedsoul/clients` files + event CRM at `/thepamperedsoul/crm` | Merge tools; richer intake vs MassageBook |
| Payments | Public `/book` charges full price; staff cash/card deposit·balance·refund; ticket Stripe/demo; spa cents on founder dashboard | Production merchant approval; Stripe Elements / PCI hardening |
| Reports | Spa + event scorecard; appointments CSV export | PDF / richer MassageBook-style canned reports |
| Auth & tenancy | Demo venture/role login; architecture for JWT/RLS in [../architecture/security.md](../architecture/security.md) | Production auth, server-enforced permissions, production DB |
| Data migration | MassageBook CSV import + template | Real export sample, reconciliation ownership, cutover rehearsal |
| Ticketed events | Owner planner + guest `/e/{slug}` checkout | Keep as-is unless walkthrough says otherwise; not a MassageBook substitute |
| Comms | On-screen confirmation + staff log | Email/SMS deferred this pass |

Update this table after the Dec 1 decision with owners and in/out-of-scope rows for the December 11 freeze. Detailed risk ratings: [pampered-soul-deadline-prep.md](pampered-soul-deadline-prep.md). Dec 4 runbook: [pampered-soul-dec4-status.md](pampered-soul-dec4-status.md).

## Decision log

| Date | Decision | Notes |
| --- | --- | --- |
| 2026-11-27 | Prep pack opened; full spa cutover not assumed until Dec 1 | See [pampered-soul-deadline-prep.md](pampered-soul-deadline-prep.md) |
| 2026-12-04 | Dec 1–4 window closing; continue toward Dec 7 QA | No email/SMS work this pass. See [pampered-soul-dec4-status.md](pampered-soul-dec4-status.md) |
| | | Fill Dec 1 posture table if not already recorded. |

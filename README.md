# Stemworks

Stemworks is a multi-tenant operating dashboard owned by Diaz Ventures LLC. Ventures plug into one board through module ports. Tenants never sum into each other.

## Roles (dashboard shell)

Sign in at `/`: choose a venture, then a role. That login is **locked** to the venture until you sign out. Each venture has its own owner, employees, customers, and vendors.

**Stemworks app ownership** is the exception — it can open every venture desk and board.

| Identity | Home | What they see |
| --- | --- | --- |
| Venture owner / employee / customer / vendor | That venture’s home | Only that venture |
| Stemworks app owner | `/` | Every desk and command board |

Details: [docs/architecture/roles-frontend.md](docs/architecture/roles-frontend.md).

## Ventures (teammate map)

Start with [docs/architecture/ventures.md](docs/architecture/ventures.md). Short version:

| Tenant | Desk | What it is |
| --- | --- | --- |
| Luminary Hotel & Co. | `/luminary` | Rentals + dining collection |
| Diaz Ventures LLC | `/jade` | Jade Flowers product ops (materials, batches, orders) |
| The Pampered Soul | `/thepamperedsoul` | Spa **business desk** — services, schedule, CRM, and ticketed events |

`/` is only the desk picker. The three desks stay separate. Pampered Soul events live under `/thepamperedsoul/events`. Details: [docs/architecture/pampered-soul.md](docs/architecture/pampered-soul.md).

### Pampered Soul error handling

Pampered Soul business rules use `PublicError` from `apps/web/lib/experiences/errors.ts` for deliberately user-facing messages. Its API handlers use `errorResponse` to translate validation, database, and payment failures without returning raw diagnostics. Client forms use the generic `requestJson` / `requestErrorMessage` helpers in `apps/web/lib/http.ts`; only API messages explicitly marked `publicError: true` are displayed. Unexpected failures use action-specific fallbacks. Keep diagnostic codes on the server without logging guest contacts, card data, or secrets. Payment failures must not claim that no charge occurred or automatically resubmit a purchase. Page-loading error boundaries cover the owner desk, public invites, and service bookings.

## Read this

| Document | What it settles |
| --- | --- |
| [docs/architecture/ventures.md](docs/architecture/ventures.md) | Tenants, desks, routes for teammates |
| [docs/architecture/README.md](docs/architecture/README.md) | Boundaries, shape, phase gates |
| [docs/architecture/luminary.md](docs/architecture/luminary.md) | Luminary Hotel & Co. property contract |
| [docs/architecture/jade-flowers.md](docs/architecture/jade-flowers.md) | Jade Flowers product slice |
| [docs/architecture/pampered-soul.md](docs/architecture/pampered-soul.md) | Pampered Soul spa business desk |
| [docs/team/pampered-soul-massagebook-launch.md](docs/team/pampered-soul-massagebook-launch.md) | Pampered Soul MassageBook replacement & Dec 12 launch |
| [docs/team/pampered-soul-deadline-prep.md](docs/team/pampered-soul-deadline-prep.md) | Nov 30 / Dec 1 deadline prep pack |
| [docs/architecture/invite-page.md](docs/architecture/invite-page.md) | Owner planner vs guest invite |
| [docs/architecture/experiences-crm.md](docs/architecture/experiences-crm.md) | Consent + CRM rules |
| [docs/architecture/pampered-soul-messaging.md](docs/architecture/pampered-soul-messaging.md) | Event reminders, vendor campaigns, and provider setup |
| [docs/architecture/modules.md](docs/architecture/modules.md) | Aggregates and ports |
| [docs/architecture/dashboard.md](docs/architecture/dashboard.md) | Founder board zones |
| [docs/architecture/security.md](docs/architecture/security.md) | Auth, RLS, secrets |
| [docs/architecture/pricing-finance-demo.md](docs/architecture/pricing-finance-demo.md) | Provisional pricing and accounting rules, and how to test the isolated demo |
| [docs/architecture/supabase.md](docs/architecture/supabase.md) | Hosted Postgres wiring |
| [docs/architecture/vercel.md](docs/architecture/vercel.md) | Vercel Root Directory, env vars, deploy |
| [docs/team/TODO.md](docs/team/TODO.md) | Nolan, Esmir, Ryan, Henry tasks |

## Run the desks

Postgres is required (local Docker or Supabase). Copy `apps/web/.env.example` → `apps/web/.env` and set `DATABASE_URL` / `DIRECT_URL`.

```bash
cd apps/web
npm install
npx prisma db push
npm run dev
```

Open **http://localhost:43123**

| URL | What it is |
| --- | --- |
| `/login` | Sign-in gate (venture + role, or Stemworks app owner). Use `/login?logout=1` to clear a stuck session. |
| `/` | App-owner desk hub (or redirects to `/login`) |
| `/dashboard` | Founder board (`?tenant=luminary`, `diaz_ventures`, or `pampered_soul`) |
| `/luminary` | Luminary rentals desk |
| `/luminary/rooms` | Rental list |
| `/luminary/restaurant` | Dining reservations |
| `/jade` | Jade Flowers product desk |
| `/jade/products` | Finished goods + pour a batch of 6 or 10 |
| `/jade/batches` | Batch release to inventory and recall tracking |
| `/thepamperedsoul` | Pampered Soul business hub |
| `/thepamperedsoul/events` | Ticketed invites |
| `/thepamperedsoul/calendar` | Schedule |
| `/thepamperedsoul/bookings` | Spa appointments (staff book, lifecycle, MassageBook import) |
| `/thepamperedsoul/daysheet` | Day sheet by therapist |
| `/thepamperedsoul/providers` | Therapist roster and weekly hours |
| `/thepamperedsoul/clients` | Spa client files and history |
| `/thepamperedsoul/appearance` | Owner-only guest look for invites, booking, and services |
| `/book/manage` | Client reschedule/cancel with confirmation code |
| `/book` | Client books one spa service |
| `/book?loop=1` | Lobby/kiosk loop for continuous display |
| `/e/{slug}` | Guest ticket checkout only |

### Pampered Soul demo

1. Open `/thepamperedsoul` — business hub.
2. Create an invite under Events (`/thepamperedsoul/new`), publish, open `/e/{slug}`.
3. Paid demo card: `4242 4242 4242 4242` (or use a $0 tier — no card fields).
4. Book a service at `/book`; see it on Calendar and Bookings.

## Supabase

Hosted test project: [vmfmklooppgfeslkmtoe](https://supabase.com/dashboard/project/vmfmklooppgfeslkmtoe) (`stemworks-test`). Wiring notes: [docs/architecture/supabase.md](docs/architecture/supabase.md). Hosted deploy: [docs/architecture/vercel.md](docs/architecture/vercel.md).

Candle Atelier, Jade Experiences series, Jade Haven pipeline, Postgres RLS, and live Craftybase / Marriott adapters are later slices. Stemworks does not replace the hotel property management system.

Copyright Diaz Ventures LLC. All rights reserved. See [LICENSE](LICENSE).

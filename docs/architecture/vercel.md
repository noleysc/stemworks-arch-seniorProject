# Vercel

Stemworks web app lives in `apps/web` (Next.js 14).

## Project settings

| Setting | Value |
| --- | --- |
| Root Directory | **`apps/web`** (required) |
| Framework | Next.js |
| Production branch | `main` |
| Build Command | default (`npm run build` → `scripts/vercel-build.mjs`) |

Do **not** rely on a root `vercel.json` that runs `npm install --prefix apps/web`. If Root Directory is already `apps/web`, that command breaks the build (`apps/web/apps/web`). Every Vercel project linked to this repo should set Root Directory to `apps/web`. Prefer **`stemworks-arch-senior-project`** (Next.js + `apps/web`) over the older `stemworks-flowers` project.

## Environment variables

Set these for **Production** and **Preview** (team shared env vars must be **linked** to the project):

| Key | Source |
| --- | --- |
| `DATABASE_URL` | Supabase Connect → Transaction pooler (`:6543`) + `?pgbouncer=true`. Username must be `postgres.<project-ref>` (not bare `postgres`). |
| `DIRECT_URL` | Supabase Connect → Session pooler (`:5432`) or direct. Same `postgres.<project-ref>` username on the pooler host. |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API → `anon` |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` |
| `STRIPE_SECRET_KEY` | Stripe test mode → `sk_test_…` |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe test mode → `pk_test_…` |
| `JADE_EVENTS_STRIPE_SECRET_KEY` | Jade Experiences' Stripe test secret, required for paid Jade tickets |
| `MESSAGING_EMAIL_PROVIDER` | `demo` until Gmail/Resend is ready |
| `MESSAGING_PUBLIC_URL` | Production HTTPS origin (e.g. `https://stemworks-arch-senior-project.vercel.app`) |
| `MESSAGING_JOB_SECRET` | High-entropy secret for `/api/experiences/messaging/run` |
| `MESSAGING_UNSUBSCRIBE_SECRET` | High-entropy secret; keep stable once links ship |
| `CRON_SECRET` | Optional; Vercel Cron may send this as `Authorization: Bearer …` |
| `STAFF_AUTH_REQUIRED` | `true` on Production so desks use Supabase email/password |
| `ALLOW_DEMO_LOGIN` | `false` on Production (omit or `true` only for Preview demos) |
| `STAFF_MEMBERSHIPS` | JSON map of staff email → `{ venture, role }` or `{ appOwner: true }` |
| `STAFF_SESSION_SECRET` | Optional dedicated high-entropy signing key; otherwise uses the server-only Supabase service role key |

`apps/web/vercel.json` schedules daily `GET /api/experiences/messaging/run` (Hobby plan limit; raise frequency on Pro). The route also accepts `CRON_SECRET` or `MESSAGING_JOB_SECRET` as the bearer token. Manual `POST` with the job secret still works anytime.

After changing env vars, **Redeploy**.

## Database on deploy

`npm run build` on Vercel runs `prisma db push` before `next build` so the hosted Postgres schema matches `apps/web/prisma/schema.prisma`. Local `next build` skips that step unless `VERCEL=1`.

Configure Preview with its own database so preview builds do not change the production schema.

From a machine with the same `DIRECT_URL` as Vercel you can also sync manually:

```bash
cd apps/web
npx prisma db push
```

## Verify

- Production: https://stemworks-arch-senior-project.vercel.app
- `GET /api/v1/runtime/health` — keys present, `paymentMode: "stripe"` when Stripe is set
- `GET /api/v1/supabase/health` — Auth health
- `GET /api/experiences/events` — empty list `[]` (or existing rows), not a 500
- Paid `/book` or ticket checkout with `4242…` appears in Stripe **Test** payments.

On Vercel, paid checkout requires Stripe keys; the local card stub is disabled.

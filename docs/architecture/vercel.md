# Vercel

Stemworks web app lives in `apps/web` (Next.js 14).

## Project settings

| Setting | Value |
| --- | --- |
| Root Directory | **`apps/web`** (required) |
| Framework | Next.js |
| Production branch | `main` |

Do **not** rely on a root `vercel.json` that runs `npm install --prefix apps/web`. If Root Directory is already `apps/web`, that command breaks the build (`apps/web/apps/web`). Every Vercel project linked to this repo should set Root Directory to `apps/web`.

## Environment variables

Set these for **Production** and **Preview** (see `apps/web/.env.example`):

| Key | Source |
| --- | --- |
| `DATABASE_URL` | Supabase Connect → **Direct** → Transaction pooler (`:6543`) + `?pgbouncer=true` |
| `DIRECT_URL` | Supabase Connect → **Direct** → Session pooler (`:5432`) or direct (or same as `DATABASE_URL` for simple setups) |
| `NEXT_PUBLIC_SUPABASE_URL` | Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project Settings → API → `anon` |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` |
| `STRIPE_SECRET_KEY` | Stripe test mode → `sk_test_…` |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Stripe test mode → `pk_test_…` |
| `JADE_EVENTS_STRIPE_SECRET_KEY` | Jade Experiences' Stripe test secret, required for paid Jade tickets |

After changing env vars, **Redeploy**.

## First-time database

From a machine with the same `DIRECT_URL` as Vercel:

```bash
cd apps/web
npx prisma db push
```

That creates the Stemworks tables in Supabase. Deployments do not run migrations automatically.

## Verify

- `GET /api/v1/runtime/health` — all keys present, `paymentMode: "stripe"`
- `GET /api/v1/supabase/health` — Auth health
- Paid `/book` or ticket checkout with `4242…` appears in Stripe **Test** payments

On Vercel, paid checkout **requires** Stripe keys (local card stub is disabled).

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
| `DATABASE_URL` | Test project `stemworks-test` (`vmfmklooppgfeslkmtoe`) Transaction pooler (`:6543`) + `?pgbouncer=true`. Username must be `postgres.<project-ref>`. |
| `DIRECT_URL` | Same test project Session pooler (`:5432`) or direct. |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://vmfmklooppgfeslkmtoe.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Test project Settings → API → `anon` |
| `SUPABASE_SERVICE_ROLE_KEY` | Test project Settings → API → `service_role` |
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
| `STEMWORKS_PRICING_FINANCE_ENABLED` | `true` to enable pricing, subscriptions and Financial Management after applying their migrations |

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

## Roll out pricing and Financial Management

1. Use a separate Supabase database for Preview. For each environment, use its direct or session-pooler URL as `DIRECT_URL` in your terminal (with `sslmode=require` for Supabase), then run:

   ```bash
   cd apps/web
   npm ci
   npm run pricing-finance:migrate
   ```

   The command applies versioned migrations to `stemworks_pricing_finance` in that database. Keep this schema out of Supabase's exposed Data API schemas. The Vercel build continues to manage the existing desk schema separately. There is no localhost data import; pricing starts with the default catalog.
2. In Vercel, set `STEMWORKS_PRICING_FINANCE_ENABLED=true`, `STAFF_AUTH_REQUIRED=true`, and `ALLOW_DEMO_LOGIN=false` for the environment you are deploying. In `STAFF_MEMBERSHIPS`, keep an app owner (`{ "appOwner": true }`) and a separate venture owner (`{ "venture": "diaz_ventures", "role": "owner" }`, for example). Both emails must have accounts in that environment's Supabase Auth.
3. On Preview, sign in as the app owner and open `/platform/pricing`. Verify catalog publication and restore. As the venture owner, open `/account/pricing`, activate a simulated subscription with the Financial Management block, and schedule a billing interval change. Open `/account/finance`, grant yourself finance administrator, and verify journal posting, reconciliation, and CSV export. Verify the app owner and an employee without a finance grant cannot read the ledger.
4. Apply the migrations and set the variables for Production, then merge to `main`. Smoke-test those three pages on the main URL using the matching accounts. Subscription charges and bank activity are simulated. To turn the features off, set `STEMWORKS_PRICING_FINANCE_ENABLED=false` and redeploy; the stored records stay in place.

## Verify

- Production: https://stemworks-arch-senior-project.vercel.app
- `GET /api/v1/runtime/health` — keys present, `paymentMode: "stripe"` when Stripe is set
- `GET /api/v1/supabase/health` — Auth health
- `GET /api/experiences/events` — empty list `[]` (or existing rows), not a 500
- Paid `/book` or ticket checkout with `4242…` appears in Stripe **Test** payments.

On Vercel, paid checkout requires Stripe keys; the local card stub is disabled.

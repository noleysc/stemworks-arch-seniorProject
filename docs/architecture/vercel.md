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
| `STAFF_MEMBERSHIPS` | Legacy JSON map of staff email → `{ venture, role }` or `{ appOwner: true }`; existing accounts are imported when they sign in or an owner opens People |
| `STAFF_SESSION_SECRET` | Optional dedicated high-entropy signing key; otherwise uses the server-only Supabase service role key |
| `ACCOUNT_INVITE_SECRET` | Optional dedicated high-entropy encryption key for pending invitations. Defaults to `SUPABASE_SERVICE_ROLE_KEY`; keep the chosen key stable while invitations are pending. |

`apps/web/vercel.json` schedules daily `GET /api/experiences/messaging/run` (Hobby plan limit; raise frequency on Pro). The route also accepts `CRON_SECRET` or `MESSAGING_JOB_SECRET` as the bearer token. Manual `POST` with the job secret still works anytime.

After changing env vars, **Redeploy**.

## Database on deploy

`npm run build` on Vercel runs `prisma db push` for the existing desks and applies versioned pricing and finance migrations before `next build`. The migrations use the existing `DIRECT_URL` (direct or session pooler) and manage only the `stemworks_pricing_finance` schema. Keep this schema out of Supabase's exposed Data API schemas. Local builds skip these database steps unless `VERCEL=1`.

Configure Preview with its own database so preview builds do not change the production schema.

With Supabase credentials configured, the build also installs [`prisma/accounts.sql`](../../apps/web/prisma/accounts.sql) in that project's Postgres database using `DIRECT_URL`. The migration keeps memberships and invitation data in a private schema and makes only a service-role account status check available through the Data API. `DATABASE_URL`, `DIRECT_URL`, and `NEXT_PUBLIC_SUPABASE_URL` must refer to the same Supabase project for account provisioning. Plain local Postgres still supports demo desks; it does not run Supabase Auth.

## Verify account management

1. After deploying, sign out and back in with an existing App Owner account. Open **People**. Existing confirmed accounts from `STAFF_MEMBERSHIPS` appear under **Active accounts** without new passwords. Keep the legacy setting during rollout. The migration binds the ability to remove other App Owners to the existing verified Auth account for `jadeflowers@jadeflowers.com`; verify that account appears as an App Owner.
2. Under **Invite someone**, enter an unused test email, choose **Business Owner** and **Jade Flowers**, and select **Create invitation**. The original inviter can copy the password or reveal it again under **Pending setup**. No email is sent. The Supabase password policy must accept a 12-digit temporary credential.
3. In a private window, sign in at `/login` with the new email and temporary password. Close the window before saving and sign in again to verify setup resumes. Save a permanent password and sign in with it. The invite should move to **Active accounts**, and the temporary password should no longer sign in or be available to reveal.
4. Under **People → Active accounts**, use **Remove access → Confirm removal**. The old signed-in browser should lose access on its next request. Removal retains the venture's records and the account-management history. The last active Business Owner of a venture cannot be removed until there is another.

Business Owners can enable **Can manage Employees and Vendors** per Business Manager in People. New Vendors complete **Vendor profile** in their portal; venture owners can then use **Event vendors → Assign vendor** on a saved Jade or Pampered Soul event. This gives vendors access to their assigned event rosters; live marketing sender configuration remains separate.

From a machine with the same `DIRECT_URL` as Vercel you can also sync manually:

```bash
cd apps/web
npx prisma db push
```

To apply only the pricing and finance migrations by hand, set `DIRECT_URL` in your terminal to the direct or session pooler URL and run this from `apps/web`:

```bash
npm run pricing-finance:migrate
```

## Verify pricing and Financial Management

Pricing and finance are enabled automatically on Vercel for eligible email accounts. Pricing starts with the default catalog; local demo data is not imported. Subscription charges and bank activity are simulated.

- As an app owner, open `/platform/pricing` and check catalog publication and restore.
- As a venture owner, open `/account/pricing`, activate a simulated subscription with Financial Management, and check a scheduled billing change.
- As that venture owner, open `/account/finance`, grant yourself finance administrator, and check journal posting, reconciliation, and CSV export. An app owner and an employee without a finance grant should be denied ledger access.

## Verify

- Production: https://stemworks-arch-senior-project.vercel.app
- `GET /api/v1/runtime/health` — keys present, `paymentMode: "stripe"` when Stripe is set
- `GET /api/v1/supabase/health` — Auth health
- `GET /api/experiences/events` — empty list `[]` (or existing rows), not a 500
- Paid `/book` or ticket checkout with `4242…` appears in Stripe **Test** payments.

On Vercel, paid checkout requires Stripe keys; the local card stub is disabled.

# Accounts and role previews

Confidential. Diaz Ventures LLC · Stemworks LLC · 2026.

Staff access is scoped to a venture. Stemworks app owners can open every desk. Customer accounts have a shared directory of public listings across ventures.

Managed accounts use Supabase email sign-in and signed, versioned `stemworks_session` cookies. Production requires `STAFF_AUTH_REQUIRED=true`, `ALLOW_DEMO_LOGIN=false`, the Prisma schema and `prisma/accounts.sql` in the same database as Supabase Auth. Enable email signup and confirmation for self-service customers. Keep email verification enabled for staff membership imports.

## Customers

Create a customer account on `/login`, confirm the email and sign in. The first verified login creates a customer membership. The required venture column is a compatibility value and grants no desk access. Profile, registration and order history use the authenticated user ID. Editing a registration email does not change its ownership. Guest registrations stay separate.

`/portal` lists configured businesses. The Jade listing combines Jade Experiences events and in-stock Jade Flowers products. Orders reserve inventory for payment at pickup. Mark a pickup delivered to deduct stock, or cancel it to release the reservation. Only public events appear in the directory; unlisted links continue working.

## View as

App owner → business owner → manager → employee → customer. Vendors are separate. The account switcher sets a separate HTTP-only preview cookie. The server checks the target against the original session on every request. Staff previews stay within the selected business; customer previews use sample details and empty account histories. Checkout simulations stay in the browser. Account administration and financial tools are unavailable during preview. Preview applies across tabs in the same browser session. Exit preview to resume normal work.

## Local demo login

1. Open `/login` while signed out (or `/` — it redirects there).
2. Select a venture (Luminary, Jade, or Pampered Soul).
3. Select a role (owner / manager / employee / vendor) and enter. Customers can use **Explore as a demo customer** without choosing a venture.
4. You are **locked** to that venture + role until **Sign out**.
5. Or choose **Enter as Stemworks app owner** to view every desk and board.

Stuck on a desk with no Sign in? Open `/login?logout=1` to clear the demo cookie.

Public surfaces stay open without login: `/book`, `/e/{slug}`.

## Session shape

```json
{
  "signedIn": true,
  "appOwner": false,
  "activeVenture": "pampered_soul",
  "role": "employee"
}
```

| Field | Meaning |
| --- | --- |
| `signedIn` | Cookie is an active demo login |
| `appOwner` | Stemworks app ownership — can open every venture |
| `activeVenture` | Locked venture (or the venture the app owner is viewing) |
| `role` | Venture role; app owners always act as `owner` while browsing |

## Roles (within one locked venture)

| UI role | Home | Sees |
| --- | --- | --- |
| Owner | `/dashboard?tenant=…` | That venture’s command board + desk |
| Employee | Venture desk | Floor ops for that venture only |
| Customer | `/portal` | Business directory, events, orders and profile |
| Vendor | `/vendor?venture=…` | That venture’s partner desk |

## App ownership

- Persona: **Stemworks Owner**
- Home: `/` multi-desk hub
- Can switch the active venture and open any desk/board
- Does **not** replace per-venture owners; those remain locked when entered via normal login

## Rules

- Middleware sends unsigned users to `/` (except public guest paths).
- Locked users hitting `/` are sent to their role home.
- Locked users cannot switch venture without signing out.
- Middleware and API handlers enforce access independently of navigation.

## Code

- Venture map: `apps/web/lib/auth/ventures.ts`
- Role map: `apps/web/lib/auth/roles.ts`
- Cookie session: `apps/web/lib/auth/session.ts`
- Auth API: `POST /api/v1/session/role` with `action`: `login_staff` | `signup_customer` | `login` | `login_app_owner` | `switch_venture` | `logout`
- Preview API: `POST /api/v1/session/preview` with `role` and `venture`, or `role: null` to exit
- Login UI: `apps/web/components/shell/login-gate.tsx`
- Shell panel: `apps/web/components/shell/session-panel.tsx`

# Pampered Soul Messaging

- When Gmail is configured, checkout automatically sends a ticket email after a free registration is confirmed or payment succeeds. The email includes the confirmation code, ticket details, and event information, regardless of marketing consent. The on-screen receipt still works if Gmail delivery fails.
- The worker sends a reminder **24 hours before the event** (including sold-out events). Guests who book inside that window receive just their ticket email. For registrations without a ticket email queued at checkout, the worker still sends the original late-booking confirmation. Pending sends use the current start date/time, location, and status. An already accepted reminder is not resent after an edit.
- Vendors sign in at `/vendor/marketing`, compose and preview a plain-text email, and send to their own subscribed contacts. The worker rechecks consent before each send. Email offers both a visible unsubscribe link and inbox one-click unsubscribe; only that vendor’s marketing is affected.
- SMS is optional. When enabled, early registrants can explicitly request one event reminder text at checkout. Vendor marketing remains email only.

## Local Gmail pilot

Event reminders and campaigns use one shared Gmail account. Campaigns show the business name followed by “via Stemworks” and direct replies to that business. You can send to a few test inboxes you control without buying a domain or setting up Resend.

1. In the Google account, enable **2-Step Verification** and create an [App Password](https://myaccount.google.com/apppasswords). Use the generated password, not your regular Gmail password. Some managed accounts do not offer this option.
2. Start with a fresh SQLite database. In PowerShell, from `apps/web`, run:

   ```powershell
   $testDb = Join-Path $env:TEMP ("pampered-gmail-" + [guid]::NewGuid().ToString("N") + ".db")
   $env:DATABASE_URL = "file:" + ($testDb -replace '\\', '/')
   npx prisma db push
   npx next dev -H 127.0.0.1 -p 43123
   ```

3. Before adding the Gmail password, sign in as the Pampered Soul demo owner at `http://localhost:43123/login`. Create a published event with a free ticket for **tomorrow, 10–15 minutes later than the current Eastern time**.
4. Stop the app. Generate two secrets with `node -e "const c=require('node:crypto'); for(let i=0;i<2;i++) console.log(c.randomBytes(32).toString('hex'))"`. Add the following to `apps/web/.env.local` and restart in the original PowerShell window so it reuses the same database:

   ```dotenv
   MESSAGING_EMAIL_PROVIDER="gmail"
   MESSAGING_OWNER_EMAIL="your-test-account@gmail.com"
   GMAIL_SMTP_USER="your-test-account@gmail.com"
   GMAIL_SMTP_APP_PASSWORD="your-generated-google-app-password"
   MESSAGING_PUBLIC_URL="http://localhost:43123"
   MESSAGING_JOB_SECRET="first-generated-secret"
   MESSAGING_UNSUBSCRIBE_SECRET="second-generated-secret"
   ```

5. Register using a test inbox without opting in to marketing. Check for the ticket email immediately after checkout; no worker command is needed. If testing a vendor campaign, also register a test inbox that opts in to that vendor.

6. To test the 24-hour reminder or a queued campaign locally, run the job from a second PowerShell window when the email is due:

   ```powershell
   $jobSecret = Read-Host "Enter MESSAGING_JOB_SECRET"
   Invoke-RestMethod -Method Post -Uri 'http://localhost:43123/api/experiences/messaging/run' -Headers @{ Authorization = "Bearer $jobSecret" }
   ```

7. Check the recipients' inboxes. Local unsubscribe links work on the machine running Stemworks. Check `OutboundMessage` for the result if there is no email. `gmail_auth_failed` means to check the mailbox and App Password; `gmail_send_failed` can indicate an SMTP/network error or provider rejection. A Gmail failure is recorded without automatic retries because SMTP cannot guarantee duplicate prevention after a disconnect.

### Owner and vendor accounts

- In Supabase Auth, provision a verified email/password account for `MESSAGING_OWNER_EMAIL`. Sign in at `/vendor/marketing` to send campaigns to people who opted in to The Pampered Soul (`the_pampered_soul`). Set `MESSAGING_OWNER_MAILING_ADDRESS` for the campaign footer. The owner does not need a vendor assignment.
- For each vendor, provision a verified Supabase Auth user and map its user ID to the vendor’s business, display name, reply-to address and mailing address in `MESSAGING_VENDOR_MEMBERSHIPS` (see below). Only the shared mailbox needs a Google App Password.
- The vendor signs in at `/vendor/marketing`, confirms the displayed sender, reply address and recipient count, and queues a test campaign. Run the same worker command to send it.

Gmail's [sending limits](https://support.google.com/mail/answer/22839) apply. Keep the pilot small. Cron, Twilio, and verified sending DNS are unnecessary for this local test.

## Deployment checklist

1. **App/database:** Deploy using a persistent, shared database that the app and the worker route both see. Apply the Prisma schema using the deployment’s database migration process (`npx prisma db push` is sufficient for local SQLite). Do not use a demo database with test registrations for live delivery. New events save a UTC start instant with the Pampered Soul desk’s Eastern time zone. Existing events without an exact start must be reviewed: edit and save their date and start time (`HH:MM AM/PM`) to enroll them. Set `MESSAGING_REQUIRE_AUTH=true` for the live desk.
2. **Supabase Auth:** Provision verified email/password accounts for Pampered Soul staff and each participating vendor. Put staff Auth user IDs in `MESSAGING_OPERATOR_IDS`. Map vendor Auth user IDs to the event `businessKey`, display name, verified reply-to mailbox, and mailing address in the server-only JSON `MESSAGING_VENDOR_MEMBERSHIPS`. Use a unique business name/key for each vendor and keep it consistent across events. Accounts not in these lists have no live messaging access. Staff sign in at `/vendor/marketing` before managing live events in their usual desk; vendor accounts do not get staff access.
3. **Gmail:** Use the Gmail settings from the pilot and set `MESSAGING_PUBLIC_URL` to the deployed HTTPS origin. The host must allow outbound SMTP to `smtp.gmail.com:465`. Use distinct, high-entropy `MESSAGING_JOB_SECRET` and `MESSAGING_UNSUBSCRIBE_SECRET` values. Keep the unsubscribe secret stable so old links continue to work.
4. **Scheduler:** For reminders, campaigns, and ticket emails queued before an interrupted dispatch, run `POST /api/experiences/messaging/run` every minute with `Authorization: Bearer <MESSAGING_JOB_SECRET>`. Use an authenticated HTTP scheduler such as **Supabase Cron** with `pg_net` (store the bearer secret in Vault). Configure one schedule, monitor failures, and allow at least 45 seconds for the request. Example scheduling SQL after enabling Cron and storing `pampered_messaging_origin` and `pampered_messaging_job_secret` in Vault:

   ```sql
   select cron.schedule('pampered-soul-messaging', '* * * * *', $$
     select net.http_post(
       url := (select decrypted_secret from vault.decrypted_secrets where name = 'pampered_messaging_origin')
         || '/api/experiences/messaging/run',
       headers := jsonb_build_object('Authorization', 'Bearer ' ||
         (select decrypted_secret from vault.decrypted_secrets where name = 'pampered_messaging_job_secret')),
       timeout_milliseconds := 45000
     );
   $$);
   ```

5. **Twilio (for SMS):** Set up a Messaging Service with a registered or verified sender for the destination market (for example, US A2P 10DLC or verified toll-free). Enable **Advanced Opt-Out** so Twilio enforces STOP on the service, then set the three `TWILIO_*` values from `.env.example`. Verify STOP with a test handset before launch. Without these values, the SMS checkbox is hidden and the worker sends email only.

Before enabling live delivery, test an upcoming event and a vendor campaign with controlled inboxes. Check the worker and provider logs: `accepted` means the provider accepted the message, not that it reached the inbox. Email retries use provider idempotency; ambiguous SMS sends are recorded as failed rather than retried and potentially duplicated. The worker records provider IDs and failure codes in `OutboundMessage` without storing rendered email or SMS there.

## Jade Experiences

The Jade dashboard links to `/jade/events`. Jade uses its own guest profiles, CRM contacts, tickets, payment account, and outbound queue. Configure the `JADE_EVENTS_*` variables in `.env.example` for live services. Jade uses demo payments with no Jade Stripe key. To enable automatic ticket emails, set its own Gmail mailbox, app password, job and unsubscribe secrets, and the shared `MESSAGING_PUBLIC_URL`. Schedule a separate `POST /api/experiences/messaging/run?desk=jade` using the Jade job secret for reminders, event updates, and campaigns. `/vendor/marketing?desk=jade` uses the Jade staff/vendor memberships.

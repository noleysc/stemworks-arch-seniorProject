import { randomUUID } from "node:crypto";
import { ChangePasswordDialog } from "@/components/shell/change-password-dialog";
import { getDemoSession } from "@/lib/auth/session";
import { campaignDesk } from "@/lib/experiences/marketing";
import { campaignDisplayName, emailConfig } from "@/lib/experiences/messaging-config";
import { signInMessaging, signOutMessaging } from "./actions";
import { CampaignComposer } from "./composer";
import { EVENT_DESKS } from "@/lib/experiences/event-desks";

export const dynamic = "force-dynamic";

export default async function MarketingPage({ searchParams }: { searchParams: { status?: string; desk?: string } }) {
  const workspace = searchParams.desk === "jade" ? "jade" : "pampered_soul";
  const config = EVENT_DESKS[workspace];
  const { identity, desk } = await campaignDesk(workspace);
  const enabled = Boolean(emailConfig(workspace));
  const canChangePassword = identity?.email && (identity.vendor || identity.operator) &&
    getDemoSession().staffEmail !== identity.email;
  return <main className="mx-auto max-w-5xl px-5 py-10 sm:py-14">
    <header className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-stone-300 pb-5">
      <div><p className="text-sm text-stone-600">{config.name}</p><h1 className="mt-1 font-display text-5xl">Messaging</h1></div>
      {identity && <div className="flex flex-wrap items-center gap-4">
        {canChangePassword && <ChangePasswordDialog surface="messaging" className="text-sm underline underline-offset-4" />}
        <form action={signOutMessaging}><input type="hidden" name="desk" value={workspace} /><button className="text-sm underline underline-offset-4">Sign out of Messaging</button></form>
      </div>}
    </header>
    {!identity || (!identity.vendor && !identity.operator) ? <form action={signInMessaging} className="max-w-sm space-y-4">
      <input type="hidden" name="desk" value={workspace} />
      <p className="text-sm leading-6 text-stone-700">Sign in with your {config.name} vendor or staff account.</p>
      {searchParams.status === "invalid" && <p role="alert" className="text-sm text-red-800">That email and password didn’t work.</p>}
      {searchParams.status === "unavailable" && <p role="alert" className="text-sm text-red-800">Messaging sign-in hasn’t been configured.</p>}
      {identity && <p role="alert" className="text-sm text-red-800">This account doesn’t have access to this event desk.</p>}
      <label className="block text-sm font-medium">Email<input required name="email" type="email" autoComplete="username" className="mt-1 block w-full rounded-lg border border-stone-300 bg-white p-2.5" /></label>
      <label className="block text-sm font-medium">Password<input required name="password" type="password" autoComplete="current-password" className="mt-1 block w-full rounded-lg border border-stone-300 bg-white p-2.5" /></label>
      <button className="rounded-lg bg-stone-950 px-4 py-2.5 text-sm font-semibold text-white">Sign in to Messaging</button>
    </form> : null}
    {identity?.operator && <p className="mb-6 text-sm text-stone-700">Signed in as staff. You can now manage events from the {config.name} event desk.</p>}
    {desk && <>
      <h2 className="mb-4 font-display text-3xl">Email from {desk.sender.senderName}</h2>
      {desk.sendingAddress && <p className="mb-4 text-sm text-stone-700">From: {campaignDisplayName(desk.sender.senderName)} &lt;{desk.sendingAddress}&gt;<br />Replies go to {desk.sender.replyTo}</p>}
      {searchParams.status === "queued" && <p role="status" className="mb-4 border-l-2 border-emerald-700 pl-3 text-sm text-emerald-900">Email queued for your subscribed contacts.</p>}
      <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
        {enabled && !desk.setupMessage ? <CampaignComposer workspace={workspace} id={randomUUID()} recipientCount={desk.recipientCount} senderName={desk.sender.senderName} mailingAddress={desk.sender.mailingAddress} /> : <p className="text-sm text-stone-700">{enabled ? desk.setupMessage : "Email delivery hasn’t been configured."}</p>}
        <section aria-label="Recent emails" className="min-w-0">
          <h3 className="font-display text-2xl">Recent emails</h3>
          {!desk.campaigns.length && <p className="mt-2 text-sm text-stone-600">You haven’t queued an email yet.</p>}
          <ul className="mt-2 divide-y divide-stone-200">
            {desk.campaigns.map((campaign) => {
              const count = (...states: string[]) => campaign.messages.filter((message) => states.includes(message.status)).length;
              return <li key={campaign.id} className="py-3"><strong className="break-words text-sm">{campaign.subject}</strong><p className="mt-1 text-sm text-stone-600">{count("accepted")} accepted · {count("queued", "sending")} pending · {count("skipped")} skipped · {count("failed")} failed</p></li>;
            })}
          </ul>
        </section>
      </div>
    </>}
  </main>;
}

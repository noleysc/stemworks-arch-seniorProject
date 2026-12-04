import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { TicketQr } from "@/components/experiences/rsvp-form";
import { formatEventWhen } from "@/lib/dates";
import { registrationStatusLabel } from "@/lib/experiences/catalog";
import { cancelGuestTicket, getGuestTicket } from "@/lib/experiences/guest-ticket";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function TicketPage({ params, searchParams }: { params: { token: string }; searchParams?: { error?: string } }) {
  const { token } = params;
  const ticket = await getGuestTicket(token);
  if (!ticket) notFound();
  const valid = ticket.event.status !== "cancelled";
  const showCode = valid && ["confirmed", "attended", "registered"].includes(ticket.status);
  const canCancel = valid && ["pending", "waitlisted", "declining", "confirmed", "registered"].includes(ticket.status) &&
    (!ticket.event.startsAt || ticket.event.startsAt > new Date());
  async function cancel() {
    "use server";
    try { await cancelGuestTicket(token); }
    catch { redirect(`/e/ticket/${token}?error=cancel`); }
    redirect(`/e/ticket/${token}`);
  }
  return (
    <main className="mx-auto max-w-lg space-y-4 px-6 py-10">
      <p className="text-sm text-slate-600">{valid ? registrationStatusLabel(ticket.status) : "Event cancelled"}</p>
      <h1 className="font-display text-4xl">{ticket.event.title}</h1>
      <p>{formatEventWhen(ticket.event.startsOn, ticket.event.startsAtLabel)} · {ticket.event.location}</p>
      <p>{ticket.ticketQuantity} × {ticket.tier?.label ?? "Admission"}</p>
      {showCode && ticket.confirmationCode ? (
        <div className="rounded-2xl border bg-white p-4">
          <p className="font-mono">{ticket.confirmationCode}</p>
          <TicketQr code={ticket.confirmationCode} />
        </div>
      ) : null}
      {canCancel ? <form action={cancel} className="space-y-2">
        {ticket.amountPaidCents ? <p className="text-sm text-slate-600">Cancellation releases your spot. Contact the host about a refund.</p> : null}
        <button className="rounded-full border px-4 py-2 text-sm">Cancel registration</button>
      </form> : null}
      {searchParams?.error ? <p role="alert" className="text-sm text-red-700">We couldn’t cancel your registration. Contact the host for help.</p> : null}
      <Link href={`/e/${ticket.event.slug}`} className="inline-block text-sm underline">Back to event</Link>
    </main>
  );
}

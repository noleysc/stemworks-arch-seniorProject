import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { TicketQr } from "@/components/experiences/rsvp-form";
import { formatEventWhen } from "@/lib/dates";
import { registrationStatusLabel } from "@/lib/experiences/catalog";
import { cancelGuestTicket, getGuestTicket } from "@/lib/experiences/guest-ticket";
import { saveTicketFeedback } from "@/lib/experiences/event-insights";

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
  async function sendFeedback(data: FormData) {
    "use server";
    try { await saveTicketFeedback(token, { rating: data.get("rating"), text: data.get("text") }); }
    catch { redirect(`/e/ticket/${token}?error=feedback`); }
    redirect(`/e/ticket/${token}?saved=feedback`);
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
      {ticket.canLeaveFeedback ? (
        <form action={sendFeedback} className="space-y-2 rounded-xl border bg-white p-4">
          <h2 className="font-display text-xl">How was the event?</h2>
          <label className="block text-sm">Rating
            <select name="rating" defaultValue={ticket.feedbackRating ?? ""} required className="ml-2 rounded border px-2 py-1">
              <option value="">Choose a rating</option>
              {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} / 5</option>)}
            </select>
          </label>
          <label className="block text-sm">Comments (optional)
            <textarea name="text" maxLength={1200} defaultValue={ticket.feedbackText ?? ""} className="mt-1 block w-full rounded border p-2" />
          </label>
          <button className="rounded-full border px-4 py-2 text-sm">{ticket.feedbackRating ? "Update feedback" : "Send feedback"}</button>
        </form>
      ) : null}
      {searchParams?.error ? <p role="alert" className="text-sm text-red-700">
        {searchParams.error === "feedback" ? "We couldn’t save your feedback. Please try again." : "We couldn’t cancel your registration. Contact the host for help."}
      </p> : null}
      <Link href={`/e/${ticket.event.slug}`} className="inline-block text-sm underline">Back to event</Link>
    </main>
  );
}

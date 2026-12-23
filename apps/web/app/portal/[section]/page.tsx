import Link from "next/link";
import { notFound } from "next/navigation";
import { ProfileForm } from "@/components/dashboard/customer-forms";
import { getDemoSession } from "@/lib/auth/session";
import { customerDetails, customerId } from "@/lib/customer";
import { formatEventWhen } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { registrationStatusLabel } from "@/lib/experiences/catalog";

export default async function AccountSection({ params: { section } }: { params: { section: string } }) {
  const session = getDemoSession();
  if (session.role !== "customer" || !session.signedIn) notFound();
  const customerAuthId = customerId(session);
  const card = "space-y-1 rounded-2xl border bg-white p-5 text-sm";
  if (section === "profile") {
    const contact = await customerDetails(session);
    if (!contact) notFound();
    return <section className="space-y-5">
      <h1 className="font-display text-4xl">My profile</h1>
      <ProfileForm contact={contact} simulate={!customerAuthId} />
    </section>;
  }
  if (section === "events") {
    const tickets = customerAuthId ? await prisma.eventRegistration.findMany({
      where: { customerAuthId, paymentStatus: { notIn: ["failed", "processing"] } },
      select: { id: true, manageToken: true, status: true, ticketQuantity: true,
        event: { select: { title: true, startsOn: true, startsAtLabel: true, status: true } } },
      orderBy: { event: { startsOn: "desc" } },
    }) : [];
    return <section className="space-y-5">
      <h1 className="font-display text-4xl">My events</h1>
      {!tickets.length && <p>Events you register for while signed in will appear here.</p>}
      {tickets.map(({ id, event, ticketQuantity, status, manageToken }) => <article key={id} className={card}>
        <h2 className="font-display text-2xl">{event.title}</h2>
        <p>{formatEventWhen(event.startsOn, event.startsAtLabel)}</p>
        <p>{event.status === "cancelled" ? "Event cancelled" : registrationStatusLabel(status)} · Tickets: {ticketQuantity}</p>
        {manageToken && <Link className="inline-block underline" href={`/e/ticket/${manageToken}`}>View registration</Link>}
      </article>)}
    </section>;
  }
  if (section !== "orders") notFound();
  const orders = customerAuthId ? await prisma.order.findMany({
    where: { customerAuthId }, orderBy: { createdAt: "desc" },
    select: { code: true, status: true, netAmountCents: true, venture: { select: { name: true } },
      lineItems: { select: { id: true, quantity: true, sku: { select: { name: true } } } } },
  }) : [];
  return <section className="space-y-5">
    <h1 className="font-display text-4xl">My orders</h1>
    {!orders.length && <p>Orders you place while signed in will appear here.</p>}
    {orders.map(order => <article key={order.code} className={card}>
      <h2 className="font-display text-2xl">{order.venture.name}</h2>
      <p>{order.code} · {order.status}</p>
      {order.lineItems.map(line => <p key={line.id}>{line.quantity} × {line.sku.name}</p>)}
      <p>${(order.netAmountCents / 100).toFixed(2)} · Pickup</p>
    </article>)}
  </section>;
}

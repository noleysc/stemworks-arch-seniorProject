import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Flower2, Hotel, Leaf } from "lucide-react";
import { getDemoSession } from "@/lib/auth/session";
import { getVenture, isVentureKey, listVentures } from "@/lib/auth/ventures";
import { customerId } from "@/lib/customer";
import { businessToday, formatEventWhen } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { ticketPriceSummary } from "@/lib/experiences/catalog";
import { JADE_EXPERIENCES, JADE_FLOWERS, PAMPERED_SOUL } from "@/lib/tenancy";
import { PickupForm } from "./customer-forms";

const businesses = {
  luminary: {
    icon: Hotel, color: "bg-sky-100 text-sky-900", events: null,
    description: "Hotel stays, dining and local gatherings in downtown Fort Myers.",
  },
  diaz_ventures: {
    icon: Flower2, color: "bg-emerald-100 text-emerald-900", events: JADE_EXPERIENCES.key,
    description: "Discover candles and home fragrance from Jade Flowers and join a Jade Experiences event.",
  },
  pampered_soul: {
    icon: Leaf, color: "bg-rose-100 text-rose-900", events: PAMPERED_SOUL.key,
    description: "Spa treatments, wellness services and events for a little time to yourself.",
  },
};

const card = "rounded-2xl border border-stone-900/10 bg-white/90 p-6";
const action = "inline-block rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white";

export async function CustomerHome({ venture }: { venture?: string }) {
  if (!isVentureKey(venture)) {
    const tenants = await prisma.tenant.findMany({
      where: { key: { in: listVentures().map(item => item.key) } },
      select: { key: true, isActive: true, ventures: {
        where: { key: { in: [PAMPERED_SOUL.key, JADE_FLOWERS.key, JADE_EXPERIENCES.key] } },
        select: { appearance: { select: { logoUrl: true } } },
      } },
    });
    return <section className="space-y-6">
      <h1 className="font-display text-4xl">Explore businesses</h1>
      <div className="grid gap-4 lg:grid-cols-3">
        {listVentures().map(item => {
          const { icon: Icon, color, description } = businesses[item.key];
          const tenant = tenants.find(row => row.key === item.key);
          if (tenant?.isActive === false) return null;
          const logo = tenant?.ventures.find(row => row.appearance?.logoUrl)?.appearance?.logoUrl;
          return <Link key={item.key} href={item.portalHref} className={`${card} group space-y-4 transition hover:border-stone-500`}>
            <div className="flex items-center justify-between">
              {logo ? <Image unoptimized src={logo} alt="" width={56} height={56} className="h-14 w-14 rounded-xl object-contain" /> :
                <span className={`rounded-2xl p-4 ${color}`}><Icon aria-hidden /></span>}
              <ArrowUpRight aria-hidden className="text-stone-400 group-hover:text-stone-950" />
            </div>
            <h2 className="font-display text-2xl">{item.name}</h2>
            <p className="text-sm leading-6 text-stone-600">{description}</p>
          </Link>;
        })}
      </div>
    </section>;
  }
  const business = businesses[venture];
  const simulate = !customerId(getDemoSession());
  const [events, products] = await Promise.all([
    business.events ? prisma.experienceEvent.findMany({
      where: {
        venture: { key: business.events, tenant: { key: venture, isActive: true } },
        eventVisibility: "public", status: { in: ["open", "full"] },
        OR: [{ endsAt: { gt: new Date() } }, { endsAt: null, startsAt: { gte: new Date() } },
          { endsAt: null, startsAt: null, startsOn: { gte: businessToday() } }],
      },
      select: { slug: true, title: true, startsOn: true, startsAtLabel: true, location: true, status: true,
        waitlistEnabled: true, tiers: { where: { isActive: true, unlockCode: null }, select: { priceCents: true } } },
      orderBy: [{ startsOn: "asc" }, { startsAt: "asc" }],
    }) : [],
    venture === "diaz_ventures" ? prisma.sku.findMany({
      where: { venture: { key: JADE_FLOWERS.key, tenant: { key: venture, isActive: true } },
        isActive: true, retailCents: { gt: 0 }, unitsOnHand: { gt: prisma.sku.fields.unitsAllocated } },
      select: { id: true, name: true, retailCents: true, unitsOnHand: true, unitsAllocated: true },
      orderBy: { name: "asc" },
    }) : [],
  ]);
  return <div className="space-y-8">
    <header className="space-y-3">
      <Link className="text-sm underline" href="/portal">All businesses</Link>
      <h1 className="font-display text-4xl">{getVenture(venture).name}</h1>
      <p className="text-stone-700">{business.description}</p>
      {venture === "pampered_soul" && <Link href="/book" className={action}>Book a service</Link>}
    </header>
    <section className="space-y-3">
      <h2 className="font-display text-3xl">Upcoming events</h2>
      {!events.length && <p className="text-sm text-stone-600">No upcoming public events right now.</p>}
      {events.map(event => <article key={event.slug} className={`${card} flex flex-wrap items-center justify-between gap-4`}>
        <div className="space-y-1">
          <h3 className="text-lg font-medium">{event.title}</h3>
          <p className="text-sm">{formatEventWhen(event.startsOn, event.startsAtLabel)} · {event.location}</p>
          <p className="text-sm text-stone-600">{ticketPriceSummary(event.tiers.map(t => t.priceCents))}</p>
        </div>
        <Link className={action} href={`/e/${event.slug}`} prefetch={false}>
          {event.status === "open" ? "View & register" : event.waitlistEnabled ? "Join waitlist" : "Full · View event"}
        </Link>
      </article>)}
    </section>
    {venture === "diaz_ventures" && <section className="space-y-3">
      <h2 className="font-display text-3xl">Products</h2>
      <p className="text-sm text-stone-600">{products.length ? "Pay at pickup. Jade Flowers will contact you to arrange a time." : "No products available right now."}</p>
      {products.map(product => <article key={product.id} className={`${card} flex flex-wrap items-center justify-between gap-4`}>
        <h3 className="font-medium">{product.name} · ${(product.retailCents / 100).toFixed(2)}</h3>
        <PickupForm skuId={product.id} unitPrice={product.retailCents} simulate={simulate}
          limit={Math.min(10, product.unitsOnHand - product.unitsAllocated)} />
      </article>)}
    </section>}
  </div>;
}

import { EventGuestsDesk } from "@/components/experiences/event-guests-desk";

export const dynamic = "force-dynamic";

export default function GuestsPage({ searchParams }: { searchParams?: { event?: string } }) {
  return <EventGuestsDesk desk="jade" slug={searchParams?.event} />;
}

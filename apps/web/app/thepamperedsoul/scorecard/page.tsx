import { EventScorecardPage } from "@/components/experiences/event-scorecard-page";

export const dynamic = "force-dynamic";

export default function Page({ searchParams }: { searchParams?: { event?: string } }) {
  return <EventScorecardPage desk="pampered_soul" slug={searchParams?.event} />;
}

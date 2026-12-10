import { EventCrmPage } from "@/components/experiences/event-crm-page";

export const dynamic = "force-dynamic";

export default function Page({ searchParams }: { searchParams?: { business?: string } }) {
  return <EventCrmPage desk="jade" selectedBusiness={searchParams?.business} />;
}

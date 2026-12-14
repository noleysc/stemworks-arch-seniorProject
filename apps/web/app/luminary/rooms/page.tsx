/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { BookingBoard } from "@/components/booking-board";
import { RoomForm } from "@/components/room-form";
import { PageHeader } from "@/components/ui/page-header";
import { listBookings } from "@/lib/bookings";
import { businessToday } from "@/lib/dates";
import { listRentalSources } from "@/lib/property";

export const dynamic = "force-dynamic";

export default async function RoomsPage({ searchParams }: { searchParams: { source?: string } }) {
  const [bookings, sources, today] = await Promise.all([
    listBookings({ kind: "room" }),
    listRentalSources(),
    Promise.resolve(businessToday()),
  ]);
  const initialSource = sources.some((source) => source.key === searchParams.source) ? searchParams.source : "all";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rentals"
        description="Confirmation codes are unique per booking source."
        actions={<RoomForm sources={sources} />}
      />
      <BookingBoard
        bookings={bookings}
        today={today}
        kind="room"
        sources={sources}
        initialSource={initialSource}
        emptyTitle="No rentals in this view"
        emptyBody="Add a stay, or import an export from one of the property's rental sources on Collect."
      />
    </div>
  );
}

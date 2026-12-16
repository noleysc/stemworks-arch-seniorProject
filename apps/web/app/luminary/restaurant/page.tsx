/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { BookingBoard } from "@/components/booking-board";
import { RestaurantForm } from "@/components/restaurant-form";
import { PageHeader } from "@/components/ui/page-header";
import { listBookings } from "@/lib/bookings";
import { businessToday } from "@/lib/dates";

export const dynamic = "force-dynamic";

export default async function RestaurantPage() {
  const bookings = await listBookings({ kind: "restaurant" });

  return (
    <div className="space-y-6">
      <PageHeader title="Restaurant" actions={<RestaurantForm />} />
      <BookingBoard
        bookings={bookings}
        today={businessToday()}
        kind="restaurant"
        emptyTitle="No tables in this view"
        emptyBody="Add a reservation or import a list from Collect."
      />
    </div>
  );
}

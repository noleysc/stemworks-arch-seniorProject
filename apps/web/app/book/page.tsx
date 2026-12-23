/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { ServiceBookForm } from "@/components/experiences/service-book-form";
import { SpaBrandMark, SpaGuestTheme } from "@/components/experiences/spa-guest-theme";
import { businessToday } from "@/lib/dates";
import { getSpaAppearance } from "@/lib/experiences/appearance";
import { DEFAULT_EVENT_LOCATION } from "@/lib/experiences/catalog";
import { getDemoSession } from "@/lib/auth/session";
import { customerDetails, simulateCheckout } from "@/lib/customer";

export const dynamic = "force-dynamic";

/** Public client booking for individual spa services. No owner chrome. */
export default async function BookServicePage({
  searchParams,
}: {
  searchParams?: { loop?: string };
}) {
  const loop = searchParams?.loop === "1" || searchParams?.loop === "true";
  const appearance = await getSpaAppearance();
  const session = getDemoSession();

  return (
    <SpaGuestTheme appearance={appearance} surface="booking" className="relative min-h-screen overflow-clip">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 12% 0%, var(--ps-wash-a), transparent 42%), radial-gradient(circle at 88% 8%, var(--ps-wash-b), transparent 36%), linear-gradient(160deg, var(--ps-bg) 0%, var(--ps-bg-mid) 55%, var(--ps-bg-end) 100%)",
        }}
      />
      <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-start lg:py-14">
        <section className="min-w-0 space-y-5 lg:sticky lg:top-10">
          <SpaBrandMark
            appearance={appearance}
            label={loop ? `${appearance.brandName} · Display loop` : appearance.brandName}
            showTagline
          />
          <h1 className="max-w-xl break-words font-display text-5xl leading-[0.95] sm:text-6xl">
            {appearance.bookingHeadline}
          </h1>
          <p className="max-w-md break-words text-base leading-7" style={{ color: "var(--ps-muted)" }}>
            {appearance.bookingIntro}
          </p>
          <p className="text-sm font-medium" style={{ color: "var(--ps-muted)" }}>
            {DEFAULT_EVENT_LOCATION}
          </p>
          {loop ? (
            <p className="max-w-md text-sm leading-6" style={{ color: "var(--ps-muted)" }}>
              Kiosk mode: services rotate automatically. After a booking confirms, this screen resets for the next
              guest.
            </p>
          ) : null}
        </section>
        <ServiceBookForm
          contact={loop ? undefined : await customerDetails(session)}
          simulate={simulateCheckout(session)}
          loop={loop}
          minDate={businessToday()}
          showIcons={appearance.showServiceIcons}
          showDetails={appearance.showServiceDetails}
        />
      </div>
    </SpaGuestTheme>
  );
}

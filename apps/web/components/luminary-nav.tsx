/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { DeskNav } from "@/components/shell/desk-nav";

const links = [
  { href: "/luminary", label: "Today", exact: true },
  { href: "/luminary/rooms", label: "Rentals" },
  { href: "/luminary/restaurant", label: "Restaurant" },
  { href: "/luminary/import", label: "Collect" },
];

export function LuminaryNav() {
  return (
    <DeskNav name="Luminary Hotel & Co." title="Rentals desk" label="Luminary desk navigation" links={links} />
  );
}

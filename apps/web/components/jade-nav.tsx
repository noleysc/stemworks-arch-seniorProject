/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { DeskNav } from "@/components/shell/desk-nav";

const links = [
  { href: "/jade", label: "Today", exact: true },
  { href: "/jade/materials", label: "Materials" },
  { href: "/jade/products", label: "Products", aliases: ["/jade/skus"] },
  { href: "/jade/batches", label: "Batches" },
  { href: "/jade/orders", label: "Orders" },
  { href: "/jade/events", label: "Events" },
];

export function JadeNav() {
  return (
    <DeskNav name="Jade Flowers" title="Product desk" label="Jade desk navigation" tone="jade" links={links} />
  );
}

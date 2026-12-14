/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

import { strict as assert } from "node:assert";
import { test } from "node:test";
import { activeNavigationHref, navigationCurrent } from "./navigation";

test("desk navigation highlights only the most specific section and preserves product aliases", () => {
  const links = [
    { href: "/", label: "Home" },
    { href: "/jade", label: "Jade" },
    { href: "/jade/products", label: "Products", aliases: ["/jade/skus"] },
    { href: "/dashboard?tenant=diaz_ventures", label: "Command board" },
  ];
  const alias = "/jade/skus/new";
  const active = activeNavigationHref(alias, links);
  assert.equal(active, "/jade/products");
  assert.equal(navigationCurrent(alias, "/jade/products", active), "location");
  assert.equal(navigationCurrent(alias, "/jade", active), undefined);
  assert.equal(activeNavigationHref("/dashboard", links), "/dashboard?tenant=diaz_ventures");
  assert.equal(activeNavigationHref("/platform/pricing", links), undefined);
});

test("local home links are exact and event detail pages keep the Events section active", () => {
  const links = [
    { href: "/thepamperedsoul", label: "Today", exact: true },
    { href: "/thepamperedsoul/events", label: "Events" },
    { href: "/thepamperedsoul/appearance", label: "Appearance" },
  ];
  assert.equal(activeNavigationHref("/thepamperedsoul/summer-event", links, links[1].href), links[1].href);
  assert.equal(activeNavigationHref("/thepamperedsoul/appearance", links, links[1].href), links[2].href);
});

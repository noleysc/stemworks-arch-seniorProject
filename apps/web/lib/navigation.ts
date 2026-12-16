/* Copyright (c) 2026 Diaz Ventures LLC. All rights reserved. Confidential and proprietary. */

export type NavigationLink = {
  href: string;
  label: string;
  exact?: boolean;
  aliases?: readonly string[];
};

export function activeNavigationHref(pathname: string, links: readonly NavigationLink[], fallbackHref?: string) {
  let active = fallbackHref;
  let matchLength = 0;
  for (const { href, aliases = [], exact } of links) {
    for (const path of [href.split("?")[0], ...aliases]) {
      if (path.length <= matchLength) continue;
      if (pathname === path || (!exact && path !== "/" && pathname.startsWith(`${path}/`))) {
        active = href;
        matchLength = path.length;
      }
    }
  }
  return active;
}

export function navigationCurrent(pathname: string, href: string, activeHref: string | undefined) {
  if (href !== activeHref) return undefined;
  return pathname === href.split("?")[0] ? "page" : "location";
}

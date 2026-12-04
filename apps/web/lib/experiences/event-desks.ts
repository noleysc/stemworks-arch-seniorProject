export const EVENT_DESKS = {
  pampered_soul: {
    name: "The Pampered Soul", key: "pampered_soul", base: "/thepamperedsoul", events: "/thepamperedsoul/events",
    businessKey: "the_pampered_soul", code: "PS", spa: true,
  },
  jade: {
    name: "Jade Experiences", key: "jade", base: "/jade/events", events: "/jade/events",
    businessKey: "jade_experiences", code: "JE", spa: false,
  },
} as const;

export type EventDesk = keyof typeof EVENT_DESKS;
export const DEFAULT_EVENT_DESK: EventDesk = "pampered_soul";

export function eventApi(path: string, desk: EventDesk) {
  return `/api/experiences/${path}${desk === "jade" ? `${path.includes("?") ? "&" : "?"}desk=jade` : ""}`;
}

export function messagingPage(desk: EventDesk, status?: string) {
  const params = new URLSearchParams();
  if (desk === "jade") params.set("desk", "jade");
  if (status) params.set("status", status);
  return `/vendor/marketing${params.size ? `?${params}` : ""}`;
}

export function referralSource(value?: string | null) {
  const source = value?.trim().toLowerCase();
  return source && /^[a-z0-9_-]{1,60}$/.test(source) ? source : "direct";
}

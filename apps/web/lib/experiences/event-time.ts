import { PublicError } from "@/lib/experiences/errors";

export const EVENT_TIME_ZONE = "America/New_York";
export const REMINDER_LEAD_MS = 24 * 60 * 60 * 1000;

export function feedbackOpensAt(event: { startsAt: Date | null; endsAt: Date | null }) {
  return event.endsAt ?? (event.startsAt ? new Date(+event.startsAt + 3_600_000) : null);
}

export function eventEnd(start: Date, startsOn: string, endsOn: string | undefined, endTime: string | undefined, timeZone: string) {
  if (endsOn && endsOn !== startsOn && !endTime) throw new PublicError("Enter an end time for the selected end date.");
  if (!endTime) return { endsOn: startsOn, endsAtLabel: null, endsAt: null };
  const [hour, minute] = endTime.split(":").map(Number);
  const label = `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
  const day = endsOn || startsOn;
  const endsAt = resolveEventStart(day, label, timeZone);
  if (endsAt <= start) throw new PublicError("The event must end after it starts.");
  return { endsOn: day, endsAtLabel: label, endsAt };
}

export function eventTimeInput(label: string | null) {
  const match = /^(\d{1,2}):(\d{2}) (AM|PM)$/i.exec(label ?? "");
  if (!match) return "";
  const hour = Number(match[1]) % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
  return `${String(hour).padStart(2, "0")}:${match[2]}`;
}

export function resolveEventStart(day: string, time: string, timeZone: string) {
  const match = /^(0?[1-9]|1[0-2]):([0-5]\d)\s+(AM|PM)$/i.exec(time);
  if (!match) throw new PublicError("Enter the event time as HH:MM AM or PM.");
  const hour = Number(match[1]) % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
  const wallTime = `${day}T${String(hour).padStart(2, "0")}:${match[2]}`;
  const nominal = new Date(`${wallTime}:00Z`);
  if (!Number.isFinite(+nominal) || !nominal.toISOString().startsWith(wallTime)) {
    throw new PublicError("Enter a valid event date.");
  }

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
  } catch {
    throw new PublicError("Choose a valid event time zone.");
  }
  const split = (date: Date) => Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  const local = ({ year, month, day, hour, minute }: Record<string, string>) => `${year}-${month}-${day}T${hour}:${minute}`;
  const offsets = new Set([-1, 0, 1].map((dayOffset) => {
    const probe = new Date(+nominal + dayOffset * REMINDER_LEAD_MS);
    return +new Date(`${local(split(probe))}:00Z`) - +probe;
  }));
  const matches = Array.from(offsets).map((offset) => new Date(+nominal - offset))
    .filter((date) => local(split(date)) === wallTime);
  if (matches.length !== 1) throw new PublicError("Choose a time outside the daylight saving clock change.");
  return matches[0];
}

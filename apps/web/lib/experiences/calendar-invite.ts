type EventDetails = {
  id: string;
  title: string;
  location: string;
  startsAt: Date | null;
  endsAt: Date | null;
  calendarRevision: number;
};

function escapeCalendarText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\r\n|\r|\n/g, "\\n").replace(/[;,]/g, "\\$&");
}

function utc(value: Date) {
  return value.toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
}

function fold(line: string) {
  const chunks: string[] = [];
  let part = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      chunks.push(part);
      part = " ";
      bytes = 1;
    }
    part += char;
    bytes += size;
  }
  chunks.push(part);
  return chunks.join("\r\n");
}

export function calendarInvite(event: EventDetails, url: string, now: Date, organizer: string, attendee: string, cancelled = false) {
  if (!event.startsAt) return undefined;
  const method = cancelled ? "CANCEL" : "REQUEST";
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Stemworks//Events//EN", `METHOD:${method}`,
    "BEGIN:VEVENT", `UID:${event.id}@stemworks.events`, `DTSTAMP:${utc(now)}`, `DTSTART:${utc(event.startsAt)}`,
    ...(event.endsAt ? [`DTEND:${utc(event.endsAt)}`] : []),
    `SEQUENCE:${event.calendarRevision}`, `STATUS:${cancelled ? "CANCELLED" : "CONFIRMED"}`,
    `SUMMARY:${escapeCalendarText(event.title)}`, `LOCATION:${escapeCalendarText(event.location)}`, `URL:${url}`,
    `ORGANIZER:mailto:${organizer}`, `ATTENDEE;RSVP=FALSE:mailto:${encodeURI(attendee)}`,
    "END:VEVENT", "END:VCALENDAR",
  ];
  return { method, content: lines.map(fold).join("\r\n") + "\r\n" };
}

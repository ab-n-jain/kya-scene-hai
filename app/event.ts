export const event = {
  title: "Saturday Night Social",
  date: "Saturday, 16 January 2027",
  time: "8:00 PM onwards",
  venue: "The Loft, Bandra West",
  city: "Mumbai, Maharashtra",
  host: "Riya Kapoor",
  start: "2027-01-16T20:00:00+05:30",
  end: "2027-01-17T02:00:00+05:30",
  capacity: 40,
};
export function isMapsLink(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port)
      return false;
    if (url.hostname === "maps.app.goo.gl") return url.pathname.length > 1;
    if (url.hostname === "goo.gl") return url.pathname.startsWith("/maps/");
    return (
      /^(maps\.|www\.)?google\.(com|co\.in|in)$/.test(url.hostname) &&
      (url.hostname.startsWith("maps.") || /^\/maps(\/|$)/.test(url.pathname))
    );
  } catch {
    return false;
  }
}
export const options = ["Going", "Maybe", "Can't make it"] as const;
export type Reply = {
  name: string;
  phone: string;
  answer: (typeof options)[number];
  invitedBy: string;
  extra: boolean;
  id: number;
};
export const blank = {
  title: "",
  host: "",
  venue: "",
  city: "",
  when: "",
  until: "",
  deadline: "",
  message: "",
  capacity: 40,
  mapsUrl: "",
};
export type Draft = typeof blank;
export type Hosted = Draft & {
  id: string;
  status: "draft" | "published" | "cancelled";
  guests: Reply[];
};
export const instant = (value: string) => value + ":00+05:30";
export function display(value: string, withTime = false) {
  if (!value || isNaN(Date.parse(instant(value)))) return "";
  return new Date(instant(value)).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: withTime ? "medium" : "full",
    ...(withTime ? { timeStyle: "short" } : {}),
  });
}
export function invitation(d: Draft, id: string) {
  const start = instant(d.when);
  const clock = (date: string) =>
    new Date(date).toLocaleTimeString("en-IN", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });
  const endText = d.until
    ? d.when.slice(0, 10) === d.until.slice(0, 10)
      ? clock(instant(d.until))
      : display(d.until, true)
    : "";
  return {
    id,
    title: d.title,
    host: d.host,
    city: d.city,
    venue: d.venue,
    message: d.message,
    capacity: d.capacity,
    mapsUrl: d.mapsUrl || "",
    start,
    end: d.until
      ? instant(d.until)
      : new Date(Date.parse(start) + 3 * 3600000).toISOString(),
    deadline: instant(d.deadline || d.when),
    deadlineText: display(d.deadline || d.when, true) + " IST",
    date: display(d.when),
    time: clock(start) + (endText ? " to " + endText : "") + " IST",
  };
}
export const sample = {
  ...event,
  id: "sample",
  deadline: event.start,
  deadlineText: "16 Jan, 8 PM IST",
  mapsUrl: "",
  message:
    "Good food, questionable dance moves and my favourite people under one roof. Bring a friend!",
};

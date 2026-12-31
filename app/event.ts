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
export function isSwiggyLink(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      (/^([a-z0-9-]+\.)*swiggy\.com$/.test(url.hostname) ||
        url.hostname === "swiggy.onelink.me")
    );
  } catch {
    return false;
  }
}
// Share buttons often copy a whole message, so pick the link out of it.
export const findLink = (text: string) => text.match(/https:\/\/\S+/)?.[0];
export const options = ["Going", "Maybe", "Can't make it"] as const;
export const prompts = {
  food: "Food preference",
  drink: "What are you drinking?",
  diet: "Any dietary restrictions?",
  song: "Suggest a song",
  note: "Message for the host",
};
export type Question = keyof typeof prompts;
export const noQuestions = {
  food: { on: false, options: [""] },
  drink: { on: false, options: [""] },
  diet: { on: false },
  song: { on: false },
  note: { on: false },
};
export type Questions = typeof noQuestions;
export const MAX_OPTIONS = 12;
export type Answers = {
  food?: string[];
  drink?: string[];
  diet?: string;
  song?: string;
  note?: string;
};
export type Reply = {
  suit: string;
  answers: Answers;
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
  swiggyUrl: "",
  // A saved poster's ID, a new JPEG data URL waiting to be saved, or empty.
  poster: "",
  questions: noQuestions,
  // Guests who are going pick a suit card, which puts them in a team.
  teams: false,
  // Guests can add YouTube songs to a shared playlist.
  playlist: false,
  // The party game. It uses the card teams, so it switches them on.
  undercover: false,
};
export const POSTER_BYTES = 1_000_000;
export const posterUrl = (poster: string) =>
  !poster
    ? "/cheers.png"
    : poster.startsWith("data:")
      ? poster
      : "/api/poster/" + poster;
export type Draft = typeof blank;
export type Hosted = Draft & {
  id: string;
  status: "draft" | "published" | "cancelled";
  guests: Reply[];
};
export const instant = (value: string) => value + ":00+05:30";
// A party counts as on for a while after its end time, or for the whole night
// when it doesn't have one.
export const over = (e: { when: string; until: string }) =>
  Date.parse(instant(e.until || e.when)) + (e.until ? 3 : 12) * 3600000 <
  Date.now();
// A party someone is hosting or going to that isn't over yet.
// "NYE '27 | One Last Party" is just "NYE '27" on the games screens.
export const shortTitle = (title: string) =>
  title.split(/\s+\|\s+/)[0].trim() || title;
export type Ongoing = Pick<
  Draft,
  "title" | "when" | "until" | "venue" | "city" | "poster" | "undercover"
> & { id: string; hosting: boolean; answer: string };
export const gamesUrl = (p: Ongoing) =>
  p.hosting && p.undercover
    ? "/host/undercover/" + p.id
    : `/invite/${p.id}/games`;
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
    swiggyUrl: d.swiggyUrl || "",
    poster: d.poster || "",
    questions: { ...noQuestions, ...d.questions },
    teams: Boolean(d.teams || d.undercover),
    undercover: Boolean(d.undercover),
    playlist: Boolean(d.playlist),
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
export type Party = ReturnType<typeof invitation>;

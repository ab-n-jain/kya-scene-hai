export type Song = { video: string; title: string; channel: string };
export type Listed = Song & { mine: boolean; by?: string };
export const SONGS_EACH = 5;
export const SONGS_MAX = 200;
// Accepts a video ID, or a link from YouTube or YouTube Music.
export function videoId(value: unknown) {
  if (typeof value !== "string") return "";
  const valid = (id?: string | null) =>
    id && /^[\w-]{11}$/.test(id) ? id : "";
  if (valid(value)) return value;
  try {
    const url = new URL(value.match(/https?:\/\/\S+/)?.[0] || "");
    if (url.hostname === "youtu.be") return valid(url.pathname.slice(1));
    if (!/^(www\.|m\.|music\.)?youtube\.com$/.test(url.hostname)) return "";
    return valid(
      url.pathname === "/watch"
        ? url.searchParams.get("v")
        : /^\/(?:shorts|live|embed)\/([\w-]+)/.exec(url.pathname)?.[1],
    );
  } catch {
    return "";
  }
}

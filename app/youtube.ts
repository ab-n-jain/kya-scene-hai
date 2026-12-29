// Server-side calls to YouTube. Searching needs a free API key. Looking up one
// video doesn't, so links still work without a key or once searches run out.
import { Song, videoId } from "./songs";
// Tests point both at a local stand-in.
const test = process.env.YOUTUBE_TEST_URL;
const site = test || "https://www.youtube.com";
const api = test || "https://www.googleapis.com";
export const canSearch = () => Boolean(process.env.YOUTUBE_API_KEY);
const decode = (text: string) =>
  text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
// YouTube names automatic artist channels "Artist - Topic".
const song = (video: string, title: string, channel: string): Song => ({
  video,
  title: title.slice(0, 200),
  channel: channel.replace(/ - Topic$/, "").slice(0, 100),
});
const get = (url: string, headers = {}) =>
  fetch(url, {
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
export async function searchYouTube(query: string): Promise<Song[] | string> {
  const params = new URLSearchParams({
    part: "snippet",
    type: "video",
    videoCategoryId: "10", // Music
    videoEmbeddable: "true",
    regionCode: "IN",
    maxResults: "8",
    q: query,
  });
  const r = await get(api + "/youtube/v3/search?" + params, {
    "X-Goog-Api-Key": process.env.YOUTUBE_API_KEY,
  });
  if (r?.ok) {
    const data = await r.json().catch(() => null);
    return (data?.items || [])
      .filter((item: any) => videoId(item?.id?.videoId))
      .map((item: any) =>
        song(
          item.id.videoId,
          decode(item.snippet.title),
          decode(item.snippet.channelTitle),
        ),
      );
  }
  const problem = r ? await r.text() : "no response";
  if (r?.status === 429 || /quota|rateLimit/i.test(problem))
    return "Today's free searches are used up. Paste a YouTube link instead.";
  console.error("YouTube search failed", r?.status, problem.slice(0, 500));
  return "Search isn't working right now. Paste a YouTube link instead.";
}
// Confirms a video exists and can be played inside other sites.
export async function findVideo(video: string): Promise<Song | string> {
  const link = "https://www.youtube.com/watch?v=" + video;
  const r = await get(
    site + "/oembed?format=json&url=" + encodeURIComponent(link),
  );
  if (!r || r.status >= 500 || r.status === 429)
    return "Couldn't reach YouTube. Try again.";
  const data = r.ok ? await r.json().catch(() => null) : null;
  if (typeof data?.title !== "string")
    return "That video can't be played here. Try another version.";
  return song(video, data.title, String(data.author_name || ""));
}

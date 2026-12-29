// Sits under /api/rsvp because the session cookie is limited to that path.
import { cookies } from "next/headers";
import { database, Db, transaction } from "../../../db";
import { publicEvent } from "../../../storage";
import { Song, SONGS_EACH, SONGS_MAX, videoId } from "../../../songs";
import { canSearch, findVideo, searchYouTube } from "../../../youtube";
const DAY = 86400000;
const GOING_ONLY = "The playlist is only for guests who are going.";
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
type Person = { host: boolean; guest: number | null };
// The playlist is only for the host and guests who are going.
async function person(party: string, db = database()): Promise<Person | null> {
  const token = (await cookies()).get("scene")?.value;
  if (!token) return null;
  const host = await db.get(
    "SELECT 1 FROM parties p JOIN accounts a ON a.phone=p.owner WHERE p.id=$1 AND a.token=$2 AND a.expires>$3",
    party,
    token,
    Date.now(),
  );
  if (host) return { host: true, guest: null };
  const reply = await db.get(
    "SELECT id FROM responses WHERE party=$1 AND token=$2 AND answer='Going' AND NOT EXISTS (SELECT 1 FROM accounts WHERE token=$2 AND expires<=$3)",
    party,
    token,
    Date.now(),
  );
  return reply ? { host: false, guest: reply.id } : null;
}
async function open(party: string, db = database()) {
  const event = await publicEvent(party, db);
  return !!event && event !== "cancelled" && event.playlist;
}
async function list(party: string, me: Person) {
  const rows = await database().all(
    "SELECT s.video,s.title,s.channel,s.guest,r.name FROM songs s LEFT JOIN responses r ON r.id=s.guest WHERE s.party=$1 ORDER BY s.added,s.video",
    party,
  );
  const mine = rows.filter((row) => me.guest && row.guest === me.guest);
  return Response.json(
    {
      songs: rows.map(({ guest, name, ...song }) => ({
        ...song,
        mine: guest === me.guest,
        // Guests don't see each other's names, only the host does.
        ...(me.host ? { by: name || "You" } : {}),
      })),
      host: me.host,
      left: me.host ? null : SONGS_EACH - mine.length,
      search: canSearch(),
    },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}
export async function GET(request: Request) {
  const party = new URL(request.url).searchParams.get("event") || "";
  if (!(await open(party))) return fail("This party has no playlist.", 404);
  const me = await person(party);
  return me ? list(party, me) : fail(GOING_ONLY, 401);
}
async function search(party: string, me: Person, input: unknown) {
  const query =
    typeof input === "string"
      ? input.trim().replace(/\s+/g, " ").toLowerCase()
      : "";
  if (query.length < 2 || query.length > 100)
    return fail("Type a song or artist to search for.");
  if (!canSearch()) return fail("Paste a YouTube link to add a song.", 503);
  const now = Date.now();
  const db = database();
  // Searches are limited per day, so everyone shares recent results.
  const saved = await db.get(
    "SELECT results FROM searches WHERE query=$1 AND at>$2",
    query,
    now - DAY,
  );
  if (saved) return Response.json({ results: saved.results });
  // Stops one person using up the day's free searches for everyone.
  const key = "songs:" + party + ":" + (me.guest ?? "host");
  const allowed = await transaction(async (tx) => {
    await tx.lock(key);
    await tx.all(
      "DELETE FROM attempts WHERE phone=$1 AND at<=$2",
      key,
      now - DAY,
    );
    const used = await tx.get(
      "SELECT count(*) total FROM attempts WHERE phone=$1",
      key,
    );
    if (Number(used!.total) >= (me.host ? 30 : 10)) return false;
    await tx.all("INSERT INTO attempts VALUES($1,$2)", key, now);
    return true;
  });
  if (!allowed)
    return fail(
      "That's all your searches for today. Paste a YouTube link instead.",
      429,
    );
  const results = await searchYouTube(query);
  if (typeof results === "string") return fail(results, 503);
  await db.all("DELETE FROM searches WHERE at<=$1", now - DAY);
  await db.all(
    "INSERT INTO searches(query,results,at) VALUES($1,$2,$3) ON CONFLICT(query) DO UPDATE SET results=excluded.results,at=excluded.at",
    query,
    JSON.stringify(results),
    now,
  );
  return Response.json({ results });
}
async function room(party: string, me: Person, video: string, db: Db) {
  const count = await db.get(
    "SELECT count(*) total,count(*) FILTER (WHERE guest=$2) mine,count(*) FILTER (WHERE video=$3) same FROM songs WHERE party=$1",
    party,
    me.guest,
    video,
  );
  if (Number(count!.same)) return "That song is already on the playlist.";
  if (!me.host && Number(count!.mine) >= SONGS_EACH)
    return `You've added ${SONGS_EACH} songs. Remove one to add another.`;
  if (Number(count!.total) >= SONGS_MAX) return "This playlist is full.";
}
async function add(party: string, me: Person, input: unknown) {
  const video = videoId(input);
  if (!video) return fail("Paste a link to a song on YouTube.");
  const early = await room(party, me, video, database());
  if (early) return fail(early, 409);
  // Ask YouTube before taking the lock, and don't trust titles from browsers.
  const song: Song | string = await findVideo(video);
  if (typeof song === "string") return fail(song);
  const problem = await transaction(async (db) => {
    await db.lock(party);
    if (!(await open(party, db))) return "This party has no playlist.";
    const full = await room(party, me, video, db);
    if (full) return full;
    await db.all(
      "INSERT INTO songs(party,video,title,channel,guest) VALUES($1,$2,$3,$4,$5)",
      party,
      video,
      song.title,
      song.channel,
      me.guest,
    );
  });
  return problem ? fail(problem, 409) : list(party, me);
}
export async function POST(request: Request) {
  if (
    !request.headers.get("content-type")?.startsWith("application/json") ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail("Request blocked", 403);
  const party = new URL(request.url).searchParams.get("event") || "";
  const data = await request.json().catch(() => null);
  if (!(await open(party))) return fail("This party has no playlist.", 404);
  const me = await person(party);
  if (!me) return fail(GOING_ONLY, 401);
  if (data?.action === "search") return search(party, me, data.query);
  if (data?.action === "add") return add(party, me, data.video);
  if (data?.action === "remove" && videoId(data.video)) {
    await database().all(
      "DELETE FROM songs WHERE party=$1 AND video=$2 AND ($3 OR guest=$4)",
      party,
      data.video,
      me.host,
      me.guest,
    );
    return list(party, me);
  }
  return fail("Invalid change.");
}

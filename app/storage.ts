import { database, Db, transaction } from "./db";
import {
  POSTER_BYTES,
  isMapsLink,
  isSwiggyLink,
  MAX_OPTIONS,
  noQuestions,
  prompts,
  Question,
  Questions,
  blank,
  Draft,
  instant,
  Ongoing,
  over,
  invitation,
} from "./event";
export async function publicEvent(id: string, db = database()) {
  const row = await db.get(
    "SELECT details,status FROM parties WHERE id=$1",
    id,
  );
  if (!row || row.status === "draft") return null;
  if (row.status === "cancelled") return "cancelled";
  return invitation({ ...blank, ...row.details }, id);
}
export async function dashboard(owner: string) {
  const db = database();
  const parties = await db.all(
    "SELECT id,details,status FROM parties WHERE owner=$1 ORDER BY created DESC",
    owner,
  );
  const guests = await db.all(
    'SELECT party,id,name,phone,answer,extra,"invitedBy",answers,suit FROM responses WHERE party=ANY($1) ORDER BY id DESC',
    parties.map((row) => row.id),
  );
  return parties.map((row) => ({
    ...blank,
    ...row.details,
    id: row.id,
    status: row.status,
    guests: guests
      .filter((g) => g.party === row.id)
      .map(({ party, ...g }) => ({ ...g, extra: Boolean(g.extra) })),
  }));
}
// The parties someone hosts, or has said yes or maybe to, soonest first.
export async function ongoing(token: string, owner = ""): Promise<Ongoing[]> {
  const rows = await database().all(
    `SELECT p.id,p.details,p.owner=$2 hosting,coalesce(r.answer,'') answer
     FROM parties p LEFT JOIN responses r ON r.party=p.id AND r.token=$1
     WHERE p.status='published' AND (p.owner=$2 OR r.answer IN ('Going','Maybe'))`,
    token,
    owner,
  );
  return rows
    .map(({ details, ...row }) => {
      const d = { ...blank, ...details };
      return {
        id: row.id,
        hosting: row.hosting,
        answer: row.answer,
        title: d.title,
        when: d.when,
        until: d.until,
        venue: d.venue,
        city: d.city,
        poster: d.poster,
        undercover: d.undercover,
      };
    })
    .filter((p) => !over(p))
    .sort((a, b) => a.when.localeCompare(b.when));
}
function readQuestions(input: any): Questions | null {
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(prompts) as Question[]) {
    const on = input?.[key]?.on;
    if (typeof on !== "boolean") return null;
    if (key !== "food" && key !== "drink") {
      result[key] = { on };
      continue;
    }
    const options = input[key].options;
    if (
      !Array.isArray(options) ||
      options.length > MAX_OPTIONS ||
      options.some((o) => typeof o !== "string" || o.length > 40)
    )
      return null;
    result[key] = {
      on,
      options: [...new Set(options.map((o) => o.trim()).filter(Boolean))],
    };
  }
  return result as Questions;
}
export const update = (
  owner: string,
  action: string,
  id: string,
  input: Draft,
) => transaction((db) => change(db, owner, action, id, input));
async function change(
  db: Db,
  owner: string,
  action: string,
  id: string,
  input: Draft,
) {
  // RSVPs take the same lock, so capacity and status can't change mid-check.
  if (id) await db.lock(id);
  const existing = await db.get(
    "SELECT status,details FROM parties WHERE id=$1 AND owner=$2",
    id,
    owner,
  );
  if (id && !existing) return "Scene not found.";
  if (action === "delete" && existing) {
    await db.all("DELETE FROM responses WHERE party=$1", id);
    await db.all("DELETE FROM posters WHERE party=$1", id);
    await db.all("DELETE FROM songs WHERE party=$1", id);
    for (const table of ["players", "guesses", "activity", "audit"])
      await db.all(
        `DELETE FROM undercover_${table} WHERE game IN (SELECT id FROM undercover_games WHERE party=$1)`,
        id,
      );
    await db.all("DELETE FROM undercover_games WHERE party=$1", id);
    await db.all("DELETE FROM parties WHERE id=$1", id);
    return;
  }
  if (action === "cancel" && existing?.status === "published") {
    await db.all("UPDATE parties SET status='cancelled' WHERE id=$1", id);
    return;
  }
  if (
    !["draft", "publish"].includes(action) ||
    existing?.status === "cancelled" ||
    !input
  )
    return "Invalid change.";
  const d = { ...blank };
  for (const key of Object.keys(blank) as (keyof Draft)[]) {
    if (
      key === "capacity" ||
      key === "poster" ||
      key === "questions" ||
      key === "teams" ||
      key === "playlist" ||
      key === "undercover"
    )
      continue;
    const link = key === "mapsUrl" || key === "swiggyUrl";
    const value = link ? (input[key] ?? "") : input[key];
    if (
      typeof value !== "string" ||
      value.length > (key === "message" ? 1000 : link ? 4096 : 100)
    )
      return "Check your event details.";
    d[key] = value.trim();
  }
  if (d.mapsUrl && !isMapsLink(d.mapsUrl))
    return "Paste an HTTPS link from Google Maps or leave the link blank.";
  if (d.swiggyUrl && !isSwiggyLink(d.swiggyUrl))
    return "Paste an HTTPS link from Swiggy or leave the link blank.";
  const questions = readQuestions(
    input.questions ?? existing?.details.questions ?? noQuestions,
  );
  if (!questions) return "Check your guest questions.";
  d.questions = questions;
  // A page opened before these switches existed doesn't send them.
  d.teams = Boolean(input.teams ?? existing?.details.teams);
  d.playlist = Boolean(input.playlist ?? existing?.details.playlist);
  d.undercover = Boolean(input.undercover ?? existing?.details.undercover);
  if (d.undercover) d.teams = true;
  const saved = existing?.details.poster || "";
  // A page opened before posters existed doesn't send one, so keep what's saved.
  d.poster = input.poster ?? saved;
  let upload: Buffer | undefined;
  if (d.poster && d.poster !== saved) {
    const data = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+=*)$/.exec(
      String(d.poster).slice(0, POSTER_BYTES * 2),
    )?.[1];
    upload = data ? Buffer.from(data, "base64") : undefined;
    if (
      !upload ||
      upload.length > POSTER_BYTES ||
      upload.readUIntBE(0, Math.min(3, upload.length)) !== 0xffd8ff
    )
      return "That poster couldn't be used. Try another image.";
    d.poster = crypto.randomUUID();
  }
  d.capacity = input.capacity;
  if (!Number.isInteger(d.capacity) || d.capacity < 1 || d.capacity > 10000)
    return "Choose a capacity between 1 and 10,000.";
  if (!d.title) return "Give your scene a name.";
  const live = action === "publish";
  if (!live && existing?.status === "published")
    return "A published scene can't become a draft.";
  for (const value of [d.when, d.until, d.deadline]) {
    if (
      value &&
      (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ||
        isNaN(Date.parse(instant(value))))
    )
      return "Check the dates.";
  }
  if (live) {
    for (const key of ["food", "drink"] as const)
      if (d.questions[key].on && !d.questions[key].options.length)
        return `Add an option for "${prompts[key]}" or switch it off.`;
    if (!d.when || !d.host || !d.venue || !d.city)
      return "Add a host, date, time, venue and city before publishing.";
    if (Date.parse(instant(d.when)) <= Date.now())
      return "Choose a future start time.";
    if (d.until && d.until <= d.when) return "End time must follow the start.";
    if (d.deadline > d.when) return "RSVPs must close by the start time.";
  }
  const count = await db.get(
    "SELECT sum(1+extra) total FROM responses WHERE party=$1 AND answer='Going'",
    id,
  );
  if (Number(count.total) > d.capacity)
    return "This would exclude confirmed guests. Increase the capacity.";
  const key = id || crypto.randomUUID();
  if (d.poster !== saved)
    await db.all("DELETE FROM posters WHERE party=$1", key);
  if (upload)
    await db.all(
      "INSERT INTO posters(id,party,data) VALUES($1,$2,$3)",
      d.poster,
      key,
      upload,
    );
  await db.all(
    "INSERT INTO parties(id,owner,status,details) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET details=excluded.details,status=excluded.status",
    key,
    owner,
    live ? "published" : "draft",
    JSON.stringify(d),
  );
}

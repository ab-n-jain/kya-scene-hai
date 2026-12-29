import { database, Db, transaction } from "./db";
import { isMapsLink, blank, Draft, instant, invitation, sample } from "./event";
export async function publicEvent(id: string, db = database()) {
  if (id === "sample") return sample;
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
    'SELECT party,id,name,phone,answer,extra,"invitedBy" FROM responses WHERE party=ANY($1) ORDER BY id DESC',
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
    "SELECT status FROM parties WHERE id=$1 AND owner=$2",
    id,
    owner,
  );
  if (id && !existing) return "Scene not found.";
  if (action === "delete" && existing) {
    await db.all("DELETE FROM responses WHERE party=$1", id);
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
    if (key === "capacity") continue;
    const value = key === "mapsUrl" ? (input[key] ?? "") : input[key];
    if (
      typeof value !== "string" ||
      value.length > (key === "message" ? 500 : key === "mapsUrl" ? 4096 : 100)
    )
      return "Check your event details.";
    d[key] = value.trim();
  }
  if (d.mapsUrl && !isMapsLink(d.mapsUrl))
    return "Paste an HTTPS link from Google Maps or leave the link blank.";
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
  await db.all(
    "INSERT INTO parties(id,owner,status,details) VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET details=excluded.details,status=excluded.status",
    key,
    owner,
    live ? "published" : "draft",
    JSON.stringify(d),
  );
}

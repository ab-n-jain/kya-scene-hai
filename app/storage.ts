import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { isMapsLink, blank, Draft, instant, invitation, sample } from "./event";
let connection: DatabaseSync;
export function database() {
  if (connection) return connection;
  const dir = process.env.SCENE_DATA || ".data";
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(dir + "/scene.sqlite");
  db.exec(`PRAGMA busy_timeout=3000;
 BEGIN IMMEDIATE;
 CREATE TABLE IF NOT EXISTS accounts(phone TEXT PRIMARY KEY,name TEXT,extra INTEGER,salt TEXT,hash BLOB,token TEXT UNIQUE,expires INTEGER);
 CREATE TABLE IF NOT EXISTS recovery(phone TEXT PRIMARY KEY,digest TEXT UNIQUE NOT NULL,expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS parties(id TEXT PRIMARY KEY,owner TEXT NOT NULL,status TEXT NOT NULL,details TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS responses(id INTEGER PRIMARY KEY AUTOINCREMENT,party TEXT NOT NULL,token TEXT NOT NULL,name TEXT NOT NULL,phone TEXT NOT NULL,answer TEXT NOT NULL,extra INTEGER NOT NULL, UNIQUE(party,token),UNIQUE(party,phone));`);
  if (
    db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type='table' AND name='guests'",
      )
      .get()
  ) {
    db.exec(
      "INSERT INTO responses SELECT id,'sample',token,name,phone,answer,extra FROM guests; ALTER TABLE guests RENAME TO original_guests;",
    );
  }
  if (
    !db
      .prepare(
        "SELECT 1 FROM pragma_table_info('responses') WHERE name='invitedBy'",
      )
      .get()
  ) {
    db.exec(
      "ALTER TABLE responses ADD COLUMN invitedBy TEXT NOT NULL DEFAULT ''",
    );
  }
  db.exec("COMMIT");
  connection = db;
  return db;
}
export function publicEvent(id: string) {
  if (id === "sample") return sample;
  const row = database()
    .prepare("SELECT details,status FROM parties WHERE id=?")
    .get(id);
  if (!row || row.status === "draft") return null;
  if (row.status === "cancelled") return "cancelled";
  return invitation(JSON.parse(String(row.details)), id);
}
export function dashboard(owner: string) {
  const db = database();
  return db
    .prepare(
      "SELECT id,details,status FROM parties WHERE owner=? ORDER BY rowid DESC",
    )
    .all(owner)
    .map((row) => ({
      ...blank,
      ...JSON.parse(String(row.details)),
      id: row.id,
      status: row.status,
      guests: db
        .prepare(
          "SELECT id,name,phone,answer,extra,invitedBy FROM responses WHERE party=? ORDER BY id DESC",
        )
        .all(String(row.id))
        .map((g) => ({ ...g, extra: Boolean(g.extra) })),
    }));
}
export function update(
  owner: string,
  action: string,
  id: string,
  input: Draft,
) {
  const db = database();
  const existing = db
    .prepare("SELECT status FROM parties WHERE id=? AND owner=?")
    .get(id, owner);
  if (id && !existing) return "Scene not found.";
  if (action === "delete" && existing) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("DELETE FROM responses WHERE party=?").run(id);
      db.prepare("DELETE FROM parties WHERE id=?").run(id);
      db.exec("COMMIT");
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
    }
    return;
  }
  if (action === "cancel" && existing?.status === "published") {
    db.prepare("UPDATE parties SET status='cancelled' WHERE id=?").run(id);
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
  const count = db
    .prepare(
      "SELECT sum(1+extra) total FROM responses WHERE party=? AND answer='Going'",
    )
    .get(id)!;
  if (Number(count.total) > d.capacity)
    return "This would exclude confirmed guests. Increase the capacity.";
  const key = id || crypto.randomUUID();
  db.prepare(
    "INSERT INTO parties VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET details=excluded.details,status=excluded.status",
  ).run(key, owner, live ? "published" : "draft", JSON.stringify(d));
}

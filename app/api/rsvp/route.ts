import { database, dashboard, update, publicEvent } from "../../storage";
import { cookies } from "next/headers";
import { options } from "../../event";
function current(token?: string, party = "sample") {
  if (
    token &&
    database()
      .prepare("SELECT 1 FROM accounts WHERE token=? AND expires<=?")
      .get(token, Date.now())
  )
    return null;
  const row =
    token &&
    database()
      .prepare(
        "SELECT id,name,phone,answer,extra,invitedBy FROM responses WHERE party=? AND token=?",
      )
      .get(party, token);
  return row ? { ...row, phone: row.phone, extra: Boolean(row.extra) } : null;
}
import {
  createHash,
  scryptSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
function profile(token?: string) {
  if (!token) return null;
  return (
    database()
      .prepare(
        "SELECT name,phone,extra FROM accounts WHERE token=? AND expires>?",
      )
      .get(token, Date.now()) || null
  );
}
function snapshot(token?: string, party = "sample") {
  return Response.json(
    { account: profile(token), reply: current(token, party) },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}
const attempts = new Map<string, number[]>();
function passwordHash(password: string, salt: string) {
  return scryptSync(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 });
}
function recover(data: Record<string, unknown>) {
  const db = database();
  if (
    typeof data.code !== "string" ||
    typeof data.password !== "string" ||
    data.password.length < 10 ||
    data.password.length > 128 ||
    data.password !== data.confirm
  )
    return fail(
      "Enter a recovery code and two matching passwords of 10 to 128 characters.",
    );
  const digest = createHash("sha256").update(data.code.trim()).digest("hex");
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db
      .prepare(
        "SELECT a.token,a.phone FROM recovery r JOIN accounts a ON r.phone=a.phone WHERE r.digest=? AND r.expires>?",
      )
      .get(digest, Date.now());
    if (!row)
      return fail(
        "This recovery code is invalid, expired or already used.",
        400,
      );
    const token = crypto.randomUUID();
    const salt = randomBytes(16).toString("hex");
    db.prepare(
      "UPDATE accounts SET token=?,expires=?,salt=?,hash=? WHERE phone=?",
    ).run(
      token,
      Date.now() + 30 * 86400000,
      salt,
      passwordHash(data.password, salt),
      row.phone,
    );
    db.prepare("UPDATE responses SET token=? WHERE token=?").run(
      token,
      row.token,
    );
    db.prepare("DELETE FROM recovery WHERE phone=?").run(row.phone);
    db.exec("COMMIT");
    attempts.delete(String(row.phone));
    return token;
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
}
function authenticate(
  data: Record<string, unknown>,
  phone: string,
  name: string,
  token: string,
) {
  const db = database();
  const times = (attempts.get(phone) || []).filter(
    (t) => Date.now() - t < 60000,
  );
  if (times.length >= 6)
    return fail("Too many attempts. Wait a minute and try again.", 429);
  attempts.set(phone, [...times, Date.now()]);
  if (
    typeof data.password !== "string" ||
    data.password.length < 10 ||
    data.password.length > 128
  )
    return fail("Use 10 to 128 characters for your password.");
  const existing = db
    .prepare("SELECT * FROM accounts WHERE phone=?")
    .get(phone);
  const salt = String(existing?.salt || randomBytes(16).toString("hex"));
  const hash = passwordHash(data.password, salt);
  const next = crypto.randomUUID();
  const expires = Date.now() + 30 * 86400000;
  if (data.action === "register") {
    if (!name || name.length > 60) return fail("Enter your name.");
    if (existing)
      return fail(
        "An account already exists for this number. Log in with your password.",
        409,
      );
    if (profile(token))
      return fail("Log out before creating another account.", 409);
    // A phone number alone doesn't prove ownership of a guest pass.
    const guest = db
      .prepare(
        "SELECT extra FROM responses WHERE token=? AND phone=? ORDER BY id DESC LIMIT 1",
      )
      .get(token, phone);
    db.exec("BEGIN IMMEDIATE");
    try {
      db.prepare("INSERT INTO accounts VALUES(?,?,?,?,?,?,?)").run(
        phone,
        name,
        Number(guest?.extra || 0),
        salt,
        hash,
        next,
        expires,
      );
      db.prepare("UPDATE responses SET token=? WHERE token=? AND phone=?").run(
        next,
        token,
        phone,
      );
      db.exec("COMMIT");
    } finally {
      if (db.isTransaction) db.exec("ROLLBACK");
    }
  } else {
    if (!existing || !timingSafeEqual(hash, existing.hash as Uint8Array))
      return fail("Check your phone number and password.", 401);
    rotate(String(existing.token), next, expires);
    db.prepare("DELETE FROM recovery WHERE phone=?").run(phone);
  }
  return next;
}
function rotate(old: string, next: string, expires: number) {
  const db = database();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE accounts SET token=?, expires=? WHERE token=?").run(
      next,
      expires,
      old,
    );
    db.prepare("UPDATE responses SET token=? WHERE token=?").run(next, old);
    db.exec("COMMIT");
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
}

function manager(token?: string) {
  const account = profile(token);
  return Response.json(
    { account, events: account ? dashboard(String(account.phone)) : [] },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}
export async function GET(request: Request) {
  const token = (await cookies()).get("scene")?.value;
  const params = new URL(request.url).searchParams;
  if (params.has("host")) return manager(token);
  const party = params.get("event") || "sample";
  const event = publicEvent(party);
  if (!event || event === "cancelled")
    return fail("Invitation unavailable", 404);
  return snapshot(token, party);
}
function fail(error: string, status = 400) {
  return Response.json({ error }, { status });
}
export async function POST(request: Request) {
  if (
    !request.headers.get("content-type")?.startsWith("application/json") ||
    request.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail("Request blocked", 403);
  const data = await request.json().catch(() => null);
  const name = typeof data?.name === "string" ? data.name.trim() : "";
  const phone =
    typeof data?.phone === "string"
      ? data.phone.replace(/[ ()-]/g, "").replace(/^(?:\+?91|0)(?=\d{10}$)/, "")
      : "";
  const jar = await cookies();
  const old = jar.get("scene")?.value;
  const party = new URL(request.url).searchParams.get("event") || "sample";
  const token =
    old &&
    (profile(old) ||
      database()
        .prepare(
          "SELECT 1 FROM responses WHERE token=? AND NOT EXISTS (SELECT 1 FROM accounts WHERE token=?)",
        )
        .get(old, old))
      ? old
      : crypto.randomUUID();
  if (data?.manage) {
    const owner = profile(token);
    if (!owner) return fail("Please log in again.", 401);
    const error = update(
      String(owner.phone),
      data.manage,
      typeof data.id === "string" ? data.id : "",
      data.details,
    );
    if (error) return fail(error);
    return manager(token);
  }
  if (data?.action === "logout") {
    rotate(token, crypto.randomUUID(), 0);
    jar.set("scene", "", { path: "/api/rsvp", maxAge: 0 });
    return snapshot();
  }
  function respond(id: string) {
    jar.set("scene", id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/api/rsvp",
      maxAge: 30 * 86400,
      secure: new URL(request.url).protocol === "https:",
    });
    return snapshot(id, party);
  }
  if (data?.action === "recover") {
    const result = recover(data);
    return typeof result === "string" ? respond(result) : result;
  }
  if (!/^[6-9]\d{9}$/.test(phone))
    return fail("Enter a 10-digit Indian mobile number.");
  if (data.action === "register" || data.action === "login") {
    const result = authenticate(data, phone, name, token);
    return typeof result === "string" ? respond(result) : result;
  }
  if (!name || name.length > 60 || !options.includes(data.answer))
    return fail("Enter your name and choose a response.");
  const db = database();
  const event = publicEvent(party);
  if (!event || event === "cancelled")
    return fail("Invitation unavailable.", 404);
  if (data.extra)
    return fail(
      "Please share the invitation so your friend can RSVP separately.",
    );
  const invitedBy =
    typeof data.invitedBy === "string" ? data.invitedBy.trim() : "";
  if (invitedBy.length > 60)
    return fail("Use 60 characters or fewer for the inviter's name.");
  db.exec("BEGIN IMMEDIATE");
  try {
    const account = profile(token);
    const prior = current(token, party);
    const ownsReply = prior?.phone === phone;
    // Only previously issued two-person tickets can retain their reserved spot.
    const extra = Number(
      ownsReply &&
        prior?.extra &&
        data.answer === "Going" &&
        !data.releaseExtra,
    );
    if (
      (account && account.phone !== phone) ||
      (!account &&
        !ownsReply &&
        db.prepare("SELECT 1 FROM accounts WHERE phone=?").get(phone))
    )
      return fail("Sign in with your account to RSVP.", 409);
    if (Date.now() >= Date.parse(event.deadline))
      return fail("RSVPs have closed.", 409);
    if (
      db
        .prepare(
          "SELECT 1 FROM responses WHERE party=? AND phone=? AND token<>?",
        )
        .get(party, phone, token)
    )
      return fail(
        "Please use the browser you first replied with or contact the host.",
        409,
      );
    const count = db
      .prepare(
        "SELECT coalesce(sum(1+extra),0) AS total FROM responses WHERE party=? AND answer='Going' AND token<>?",
      )
      .get(party, token)!;
    if (
      data.answer === "Going" &&
      Number(count.total) + 1 + extra > event.capacity
    )
      return fail(
        "There isn't enough room for this RSVP. Choose Maybe or contact the host.",
        409,
      );
    db.prepare(
      `INSERT INTO responses(party,token,name,phone,answer,extra,invitedBy) VALUES(?,?,?,?,?,?,?)
 ON CONFLICT(party,token) DO UPDATE SET name=excluded.name,phone=excluded.phone,answer=excluded.answer,extra=excluded.extra,invitedBy=excluded.invitedBy`,
    ).run(party, token, name, phone, data.answer, extra, invitedBy);
    db.prepare("UPDATE accounts SET name=?,extra=? WHERE token=?").run(
      name,
      extra,
      token,
    );
    db.exec("COMMIT");
  } finally {
    if (db.isTransaction) db.exec("ROLLBACK");
  }
  return respond(token);
}

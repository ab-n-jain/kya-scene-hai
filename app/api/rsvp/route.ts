import { database, Db, transaction } from "../../db";
import { dashboard, ongoing, update, publicEvent } from "../../storage";
import { cookies } from "next/headers";
import { Answers, options, Questions } from "../../event";
import { isSuit, openSuits, Suit } from "../../suits";
import {
  createHash,
  scryptSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
async function current(token?: string, party = "", db = database()) {
  if (
    !token ||
    (await db.get(
      "SELECT 1 FROM accounts WHERE token=$1 AND expires<=$2",
      token,
      Date.now(),
    ))
  )
    return null;
  const row = await db.get(
    'SELECT id,name,phone,answer,extra,"invitedBy",answers,suit FROM responses WHERE party=$1 AND token=$2',
    party,
    token,
  );
  return row
    ? {
        ...row,
        phone: row.phone,
        answers: row.answers,
        answer: row.answer,
        suit: row.suit,
        extra: Boolean(row.extra),
      }
    : null;
}
async function profile(token?: string, db = database()) {
  if (!token) return null;
  return (
    // The logo stays blank while it could give away a secret team.
    (await db.get(
      `SELECT name,phone,extra,CASE WHEN EXISTS(
         SELECT 1 FROM responses r JOIN parties p ON p.id=r.party
         WHERE r.token=accounts.token AND r.answer='Going' AND r.suit<>''
           AND p.status='published' AND (p.details->>'undercover')::boolean
           AND NOT EXISTS(SELECT 1 FROM undercover_games g WHERE g.party=p.id AND g.status='COMPLETED')
       ) THEN '' ELSE suit END suit
       FROM accounts WHERE token=$1 AND expires>$2`,
      token,
      Date.now(),
    )) || null
  );
}
// The logo for pages outside a party. Guests without an account keep the suit
// they picked on this device.
async function logoOf(token?: string, db = database()): Promise<string> {
  if (!token) return "";
  const account = await profile(token, db);
  if (account?.suit) return account.suit;
  const row = await db.get(
    "SELECT r.suit FROM responses r JOIN parties p ON p.id=r.party WHERE r.token=$1 AND r.suit<>'' AND NOT coalesce((p.details->>'undercover')::boolean,false) ORDER BY r.id LIMIT 1",
    token,
  );
  return row?.suit || "";
}
// Suits this guest can join at a party. Only guests who are going count.
async function openTeams(party: string, token: string, db = database()) {
  const rows = await db.all(
    "SELECT suit,sum(1+extra) total FROM responses WHERE party=$1 AND answer='Going' AND suit<>'' AND token<>$2 GROUP BY suit",
    party,
    token,
  );
  return openSuits(
    Object.fromEntries(rows.map((row) => [row.suit, Number(row.total)])),
  );
}
async function hasTeams(party: string, db = database()) {
  const event = await publicEvent(party, db);
  return !!event && event !== "cancelled" && event.teams;
}
async function snapshot(token?: string, party = "") {
  const reply = await current(token, party);
  return Response.json(
    {
      account: await profile(token),
      reply,
      suit: reply?.suit || (await logoOf(token)),
      // Set while a guest who is going still has to pick a team.
      teams:
        token &&
        reply?.answer === "Going" &&
        !reply.suit &&
        (await hasTeams(party))
          ? await openTeams(party, token)
          : null,
    },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}
// Joins a team at a party, or sets the logo of an account outside one.
async function pickSuit(token: string, party: string, suit: Suit) {
  return transaction(async (db) => {
    if (party) {
      // One pick at a time per party, so two guests can't unbalance the teams.
      await db.lock(party);
      if (!(await hasTeams(party, db)))
        return fail("The host isn't using card teams for this party.", 409);
      const reply = await current(token, party, db);
      if (reply?.answer !== "Going")
        return fail("Say you're going to pick a suit.", 401);
      if (reply.suit && reply.suit !== suit)
        return fail("You're already in a team for this party.", 409);
      const teams = await openTeams(party, token, db);
      if (!reply.suit && !teams.includes(suit))
        return Response.json(
          { error: "That team just filled up. Pick another suit.", teams },
          { status: 409 },
        );
      await db.all(
        "UPDATE responses SET suit=$1 WHERE party=$2 AND token=$3",
        suit,
        party,
        token,
      );
    }
    // The first pick stays as the logo. Teams can differ between parties.
    const account = await db.get(
      "UPDATE accounts SET suit=CASE WHEN suit='' THEN $1 ELSE suit END WHERE token=$2 AND expires>$3 RETURNING suit",
      suit,
      token,
      Date.now(),
    );
    if (!party && !account) return fail("Log in to pick a suit.", 401);
  });
}
// Kept in the database because serverless instances don't share memory.
const limited = (phone: string) =>
  transaction(async (db) => {
    await db.lock("attempts:" + phone);
    const since = Date.now() - 60000;
    await db.all(
      "DELETE FROM attempts WHERE phone=$1 AND at<=$2",
      phone,
      since,
    );
    const row = await db.get(
      "SELECT count(*) total FROM attempts WHERE phone=$1",
      phone,
    );
    if (Number(row!.total) >= 6) return true;
    await db.all("INSERT INTO attempts VALUES($1,$2)", phone, Date.now());
    return false;
  });
function passwordHash(password: string, salt: string) {
  return scryptSync(password, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 });
}
async function recover(data: Record<string, unknown>) {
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
  const password = data.password;
  const digest = createHash("sha256").update(data.code.trim()).digest("hex");
  return transaction(async (db) => {
    // Deleting first means two requests can't both use the code.
    const used = await db.get(
      "DELETE FROM recovery WHERE digest=$1 AND expires>$2 RETURNING phone",
      digest,
      Date.now(),
    );
    const row =
      used &&
      (await db.get(
        "SELECT token FROM accounts WHERE phone=$1 FOR UPDATE",
        used.phone,
      ));
    if (!row)
      return fail(
        "This recovery code is invalid, expired or already used.",
        400,
      );
    const token = crypto.randomUUID();
    const salt = randomBytes(16).toString("hex");
    await db.all(
      "UPDATE accounts SET token=$1,expires=$2,salt=$3,hash=$4 WHERE phone=$5",
      token,
      Date.now() + 30 * 86400000,
      salt,
      passwordHash(password, salt),
      used.phone,
    );
    await db.all(
      "UPDATE responses SET token=$1 WHERE token=$2",
      token,
      row.token,
    );
    await db.all("DELETE FROM attempts WHERE phone=$1", used.phone);
    return token;
  });
}
async function authenticate(
  data: Record<string, unknown>,
  phone: string,
  name: string,
  token: string,
) {
  if (await limited(phone))
    return fail("Too many attempts. Wait a minute and try again.", 429);
  if (
    typeof data.password !== "string" ||
    data.password.length < 10 ||
    data.password.length > 128
  )
    return fail("Use 10 to 128 characters for your password.");
  const existing = await database().get(
    "SELECT * FROM accounts WHERE phone=$1",
    phone,
  );
  const salt = String(existing?.salt || randomBytes(16).toString("hex"));
  const hash = passwordHash(data.password, salt);
  const next = crypto.randomUUID();
  const expires = Date.now() + 30 * 86400000;
  if (data.action === "register") {
    if (!name || name.length > 60) return fail("Enter your name.");
    const taken = () =>
      fail(
        "An account already exists for this number. Log in with your password.",
        409,
      );
    if (existing) return taken();
    if (await profile(token))
      return fail("Log out before creating another account.", 409);
    return transaction(async (db) => {
      // A phone number alone doesn't prove ownership of a guest pass.
      const guest = await db.get(
        "SELECT extra,(SELECT suit FROM responses WHERE token=$1 AND phone=$2 AND suit<>'' ORDER BY id LIMIT 1) suit FROM responses WHERE token=$1 AND phone=$2 ORDER BY id DESC LIMIT 1",
        token,
        phone,
      );
      const created = await db.get(
        "INSERT INTO accounts(phone,name,extra,salt,hash,token,expires,suit) VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(phone) DO NOTHING RETURNING phone",
        phone,
        name,
        Number(guest?.extra || 0),
        salt,
        hash,
        next,
        expires,
        guest?.suit || "",
      );
      if (!created) return taken();
      await db.all(
        "UPDATE responses SET token=$1 WHERE token=$2 AND phone=$3",
        next,
        token,
        phone,
      );
      return next;
    });
  }
  if (!existing || !timingSafeEqual(hash, existing.hash))
    return fail("Check your phone number and password.", 401);
  return transaction(async (db) => {
    // Read the token again under a lock in case another login just changed it.
    const latest = await db.get(
      "SELECT token,salt,expires FROM accounts WHERE phone=$1 FOR UPDATE",
      phone,
    );
    if (latest?.salt !== salt)
      return fail("Check your phone number and password.", 401);
    // Joins a session that is still open, so a phone and a TV can both be
    // logged in. Logging out ends it everywhere.
    const token = Number(latest.expires) > Date.now() ? latest.token : next;
    await rotate(db, latest.token, token, expires);
    await db.all("DELETE FROM recovery WHERE phone=$1", phone);
    return token;
  });
}
async function rotate(db: Db, old: string, next: string, expires: number) {
  await db.all(
    "UPDATE accounts SET token=$1,expires=$2 WHERE token=$3",
    next,
    expires,
    old,
  );
  await db.all("UPDATE responses SET token=$1 WHERE token=$2", next, old);
}

async function manager(token?: string) {
  const account = await profile(token);
  // Guests without an account keep their parties on this device. A login that
  // has run out shows nothing.
  const known =
    token &&
    (account ||
      !(await database().get("SELECT 1 FROM accounts WHERE token=$1", token)));
  return Response.json(
    {
      account,
      events: account ? await dashboard(String(account.phone)) : [],
      parties: known ? await ongoing(token, account?.phone) : [],
    },
    { headers: { "Cache-Control": "private,no-store" } },
  );
}
// Keeps only answers to questions the host has switched on.
function readAnswers(input: any, asked: Questions, declined: boolean) {
  const answers: Answers = {};
  for (const key of ["food", "drink"] as const) {
    const picked = input?.[key];
    if (!asked[key].on || declined || !picked?.length) continue;
    if (
      !Array.isArray(picked) ||
      (key === "food" && picked.length > 1) ||
      picked.some((p) => !asked[key].options.includes(p))
    )
      return null;
    answers[key] = [...new Set<string>(picked)];
  }
  for (const key of ["diet", "song", "note"] as const) {
    const text = input?.[key];
    if (!asked[key].on || (declined && key !== "note") || !text) continue;
    if (typeof text !== "string" || text.length > (key === "note" ? 500 : 200))
      return null;
    if (text.trim()) answers[key] = text.trim();
  }
  return answers;
}
export async function GET(request: Request) {
  const token = (await cookies()).get("scene")?.value;
  const params = new URL(request.url).searchParams;
  if (params.has("host")) return manager(token);
  const party = params.get("event") || "";
  const event = await publicEvent(party);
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
  const party = new URL(request.url).searchParams.get("event") || "";
  const token =
    old &&
    ((await profile(old)) ||
      (await database().get(
        "SELECT 1 FROM responses WHERE token=$1 AND NOT EXISTS (SELECT 1 FROM accounts WHERE token=$1)",
        old,
      )))
      ? old
      : crypto.randomUUID();
  if (data?.manage) {
    const owner = await profile(token);
    if (!owner) return fail("Please log in again.", 401);
    const error = await update(
      String(owner.phone),
      data.manage,
      typeof data.id === "string" ? data.id : "",
      data.details,
    );
    if (error) return fail(error);
    return manager(token);
  }
  if (data?.action === "logout") {
    await transaction((db) => rotate(db, token, crypto.randomUUID(), 0));
    jar.set("scene", "", { path: "/api/rsvp", maxAge: 0 });
    return snapshot();
  }
  if (data?.action === "suit") {
    if (!isSuit(data.suit)) return fail("Pick a suit.");
    const problem = await pickSuit(token, party, data.suit);
    if (problem) return problem;
    return snapshot(token, party);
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
    const result = await recover(data);
    return typeof result === "string" ? respond(result) : result;
  }
  if (!/^[6-9]\d{9}$/.test(phone))
    return fail("Enter a 10-digit Indian mobile number.");
  if (data.action === "register" || data.action === "login") {
    const result = await authenticate(data, phone, name, token);
    return typeof result === "string" ? respond(result) : result;
  }
  if (!name || name.length > 60 || !options.includes(data.answer))
    return fail("Enter your name and choose a response.");
  if (data.extra)
    return fail(
      "Please share the invitation so your friend can RSVP separately.",
    );
  const invitedBy =
    typeof data.invitedBy === "string" ? data.invitedBy.trim() : "";
  if (invitedBy.length > 60)
    return fail("Use 60 characters or fewer for the inviter's name.");
  const problem = await transaction(async (db) => {
    // One RSVP at a time per party, so the last spot can't be given out twice.
    await db.lock(party);
    const event = await publicEvent(party, db);
    if (!event || event === "cancelled")
      return fail("Invitation unavailable.", 404);
    const account = await profile(token, db);
    const prior = await current(token, party, db);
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
        (await db.get("SELECT 1 FROM accounts WHERE phone=$1", phone)))
    )
      return fail("Sign in with your account to RSVP.", 409);
    if (Date.now() >= Date.parse(event.deadline))
      return fail("RSVPs have closed.", 409);
    if (
      await db.get(
        "SELECT 1 FROM responses WHERE party=$1 AND phone=$2 AND token<>$3",
        party,
        phone,
        token,
      )
    )
      return fail(
        "Please use the browser you first replied with or contact the host.",
        409,
      );
    const count = await db.get(
      "SELECT coalesce(sum(1+extra),0) AS total FROM responses WHERE party=$1 AND answer='Going' AND token<>$2",
      party,
      token,
    );
    if (
      data.answer === "Going" &&
      Number(count!.total) + 1 + extra > event.capacity
    )
      return fail(
        "There isn't enough room for this RSVP. Choose Maybe or contact the host.",
        409,
      );
    const answers = readAnswers(
      data.answers ?? prior?.answers,
      event.questions,
      data.answer === "Can't make it",
    );
    if (!answers)
      return fail("The host changed the questions. Refresh and try again.");
    // Guests keep their team while they stay going. Otherwise reuse their suit
    // if that team is open here, or leave it empty so they pick again.
    let suit =
      prior?.suit ||
      // A suit people have already seen would give a secret team away.
      (event.teams && !event.undercover ? await logoOf(token, db) : "");
    if (
      suit &&
      data.answer === "Going" &&
      !(prior?.answer === "Going" && prior.suit) &&
      !(await openTeams(party, token, db)).includes(suit as Suit)
    )
      suit = "";
    if (data.answer !== "Going") suit = prior?.suit || "";
    const values = [
      name,
      phone,
      data.answer,
      extra,
      invitedBy,
      party,
      token,
      JSON.stringify(answers),
      suit,
    ];
    // Updating first avoids using up a pass number on every change.
    const updated = await db.get(
      'UPDATE responses SET name=$1,phone=$2,answer=$3,extra=$4,"invitedBy"=$5,answers=$8,suit=$9 WHERE party=$6 AND token=$7 RETURNING id',
      ...values,
    );
    if (!updated)
      await db.all(
        'INSERT INTO responses(name,phone,answer,extra,"invitedBy",party,token,answers,suit) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        ...values,
      );
    await db.all(
      "UPDATE accounts SET name=$1,extra=$2 WHERE token=$3",
      name,
      extra,
      token,
    );
  });
  return problem ?? respond(token);
}

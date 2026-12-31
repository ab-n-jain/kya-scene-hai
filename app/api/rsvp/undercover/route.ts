// Sits under /api/rsvp because the session cookie is limited to that path.
import { cookies } from "next/headers";
import { database, Db, Row, transaction } from "../../../db";
import { isSuit } from "../../../suits";
import {
  accept,
  announce,
  claim,
  close,
  currentGame,
  enabled,
  finalise,
  forget,
  guess,
  guestView,
  hostView,
  joinLate,
  moveReveal,
  pastGame,
  pastView,
  phaseOf,
  playedBefore,
  Refused,
  reset,
  setEnd,
  skipOpening,
  start,
  suspects,
  swap,
  verify,
} from "../../../undercover/game";
const fail = (error: string, status = 400) =>
  Response.json({ error }, { status });
const send = (body: unknown) =>
  Response.json(body, { headers: { "Cache-Control": "private,no-store" } });
async function hostOf(party: string, db: Db) {
  const token = (await cookies()).get("scene")?.value;
  const row =
    token &&
    (await db.get(
      "SELECT p.owner FROM parties p JOIN accounts a ON a.phone=p.owner WHERE p.id=$1 AND a.token=$2 AND a.expires>$3",
      party,
      token,
      Date.now(),
    ));
  return row ? String(row.owner) : null;
}
async function guestOf(party: string, db: Db) {
  const token = (await cookies()).get("scene")?.value;
  if (!token) return;
  return db.get(
    "SELECT id,answer FROM responses WHERE party=$1 AND token=$2 AND NOT EXISTS (SELECT 1 FROM accounts WHERE token=$2 AND expires<=$3)",
    party,
    token,
    Date.now(),
  );
}
const playerOf = (game: Row, guest: Row, db: Db) =>
  db.get(
    "SELECT * FROM undercover_players WHERE game=$1 AND guest=$2",
    game.id,
    guest.id,
  );
const handled = async (work: () => Promise<Response>) => {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Refused) return fail(error.message, error.status);
    throw error;
  }
};
export const GET = (request: Request) =>
  handled(async () => {
    const params = new URL(request.url).searchParams;
    const db = database();
    const party = params.get("event") || "";
    const event = await enabled(party, db);
    if (!event) return fail("Undercover isn't on for this party.", 404);
    const host = await hostOf(party, db);
    const past = params.get("past");
    if (past) {
      const old = await pastGame(party, past, db);
      const guest = await guestOf(party, db);
      const me = guest && (await playerOf(old, guest, db));
      if (!me?.rank && guest?.answer !== "Going" && !host)
        return fail("Only guests can see these results.", 401);
      return send(pastView(old, me?.rank ? me : undefined));
    }
    const game = await currentGame(party, db);
    if (params.has("host"))
      return host
        ? send(await hostView(game, event.title, db))
        : fail("Log in as the host of this party.", 401);
    const guest = await guestOf(party, db);
    const me = guest && (await playerOf(game, guest, db));
    if (
      !me?.rank &&
      guest?.answer !== "Going" &&
      !host &&
      !(guest && (await playedBefore(party, guest, db)))
    )
      return fail("Only guests who are going can play.", 401);
    if (params.has("suspects")) {
      if (!me?.rank) return fail("You're not in this game.", 401);
      return send({ suspects: await suspects(game, me, db) });
    }
    const now = Date.now();
    if (me && now - me.seen > 20000)
      await db.all(
        "UPDATE undercover_players SET seen=$1 WHERE id=$2",
        now,
        me.id,
      );
    return send(await guestView(game, me, Boolean(host), db));
  });
async function asHost(game: Row, host: string, data: any, db: Db) {
  const lobby = () => {
    if (phaseOf(game) !== "LOBBY")
      throw new Refused("Players are locked once the game starts.");
  };
  const person = async () => {
    const row = await db.get(
      "SELECT id,phone,answer FROM responses WHERE id=$1 AND party=$2",
      typeof data.guest === "number" ? data.guest : 0,
      game.party,
    );
    if (!row) throw new Refused("Guest not found.", 404);
    return row;
  };
  switch (data.action) {
    case "start":
      return start(game, db);
    case "skip-opening":
      return skipOpening(game, db);
    case "announce":
      return announce(game, data.text, db);
    case "unannounce":
      return void (await db.all(
        "DELETE FROM undercover_activity WHERE id=$1 AND game=$2 AND kind='host'",
        Number(data.id) || 0,
        game.id,
      ));
    case "verify":
      return verify(game, data.player, data.outcome, host, db);
    case "end-time":
      return setEnd(game, data.minutes, db);
    case "close":
      return close(game, db);
    case "finalise":
      return finalise(game, db);
    case "reveal":
      return moveReveal(game, data.move, data.version, db);
    case "reset":
      return reset(game, db);
    case "forget":
      return forget(game.party, data.game, db);
    case "include": {
      if (data.on !== true) lobby();
      const row = await person();
      if (row.phone === host)
        throw new Refused("The host runs the game, so they can't play.");
      if (row.answer !== "Going") throw new Refused("This guest isn't going.");
      if (phaseOf(game) !== "LOBBY") return joinLate(game, row.id, db);
      return void (await db.all(
        "INSERT INTO undercover_players(game,guest,joined,excluded) VALUES($1,$2,$3,$4) ON CONFLICT(game,guest) DO UPDATE SET excluded=excluded.excluded",
        game.id,
        row.id,
        Date.now(),
        data.on !== true,
      ));
    }
    case "team": {
      lobby();
      if (!isSuit(data.suit)) throw new Refused("Pick a team.", 400);
      return void (await db.all(
        "UPDATE responses SET suit=$1 WHERE id=$2",
        data.suit,
        (await person()).id,
      ));
    }
    case "rename": {
      if (["REVEAL", "COMPLETED"].includes(phaseOf(game)))
        throw new Refused("Names are locked once the reveal starts.");
      const name = typeof data.name === "string" ? data.name.trim() : "";
      if (!name || name.length > 60)
        throw new Refused("Enter a name of up to 60 characters.", 400);
      return void (await db.all(
        "UPDATE responses SET name=$1 WHERE id=$2",
        name,
        (await person()).id,
      ));
    }
  }
  throw new Refused("Invalid change.", 400);
}
async function asGuest(game: Row, data: any, db: Db) {
  const guest = await guestOf(game.party, db);
  if (!guest) throw new Refused("RSVP as Going to play.", 401);
  if (data.action === "join") {
    if (guest.answer !== "Going")
      throw new Refused("RSVP as Going to play.", 401);
    if (await hostOf(game.party, db))
      throw new Refused("You're running this game, so you can't play it.");
    const row = await db.get(
      "INSERT INTO undercover_players(game,guest,joined,seen) VALUES($1,$2,$3,$3) ON CONFLICT(game,guest) DO UPDATE SET seen=excluded.seen RETURNING excluded",
      game.id,
      guest.id,
      Date.now(),
    );
    if (row!.excluded)
      throw new Refused("The host has left you out of this game. Ask them.");
    if (phaseOf(game) !== "LOBBY") await joinLate(game, guest.id, db);
    return;
  }
  const me = await playerOf(game, guest, db);
  if (!me?.rank) throw new Refused("You're not in this game.", 401);
  switch (data.action) {
    case "accept":
      return accept(game, me, data.mission, db);
    case "swap":
      return swap(game, me, db);
    case "claim":
      return claim(game, me, db);
    case "guess":
      return guess(game, me, data.target, data.mission, db);
  }
  throw new Refused("Invalid change.", 400);
}
export const POST = (request: Request) =>
  handled(async () => {
    if (
      !request.headers.get("content-type")?.startsWith("application/json") ||
      request.headers.get("sec-fetch-site") === "cross-site"
    )
      return fail("Request blocked", 403);
    const params = new URL(request.url).searchParams;
    const party = params.get("event") || "";
    const data = await request.json().catch(() => null);
    if (!data) return fail("Invalid change.");
    await transaction(async (db) => {
      // One change at a time per party. RSVPs take the same lock.
      await db.lock(party);
      if (!(await enabled(party, db)))
        throw new Refused("Undercover isn't on for this party.", 404);
      const host = params.has("host") ? await hostOf(party, db) : null;
      if (params.has("host") && !host)
        throw new Refused("Log in as the host of this party.", 401);
      const game = await currentGame(party, db);
      await (host ? asHost(game, host, data, db) : asGuest(game, data, db));
    });
    return GET(request);
  });

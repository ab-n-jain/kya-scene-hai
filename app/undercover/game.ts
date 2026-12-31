import { randomInt } from "node:crypto";
import { database, Db, Row } from "../db";
import { publicEvent } from "../storage";
import { isSuit, Suit, suitNames, suits } from "../suits";
import { missions } from "./missions";
import {
  agentName,
  Message,
  Mission,
  Outcome,
  Phase,
  ranks,
  RULES,
} from "./rules";
import { finish, Results } from "./score";
import {
  accusationsMade,
  accusationsReceived,
  arrivals,
  deadlines,
  Kind,
  templates,
} from "./ticker";
// A rejected action, with a message that is safe to show.
export class Refused extends Error {
  constructor(
    message: string,
    public status = 409,
  ) {
    super(message);
  }
}
export function shuffle<T>(list: readonly T[]) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
export async function enabled(party: string, db = database()) {
  const event = await publicEvent(party, db);
  return event && event !== "cancelled" && event.undercover ? event : null;
}
export async function currentGame(party: string, db = database()) {
  const find = () =>
    db.get(
      "SELECT * FROM undercover_games WHERE party=$1 AND status<>'ARCHIVED'",
      party,
    );
  const found = await find();
  if (found) return found;
  await db.all(
    "INSERT INTO undercover_games(id,party) VALUES($1,$2) ON CONFLICT DO NOTHING",
    crypto.randomUUID(),
    party,
  );
  return (await find())!;
}
// Deadlines take effect the moment they pass, with no background job.
export function phaseOf(game: Row, now = Date.now()): Phase {
  if (game.status !== "STARTED") return game.status;
  if (game.ends && now >= game.ends) return "VERIFICATION";
  if (now < game.opening_ends) return "OPENING";
  return now < game.selection_ends ? "MISSION_SELECTION" : "ACTIVE";
}
const during = (game: Row, ...phases: Phase[]) => {
  if (!phases.includes(phaseOf(game)))
    throw new Refused("The game has moved on, so that's no longer possible.");
};
// Whether a player's mission is final. Latecomers choose on their own clock.
const settled = (game: Row, me: Row, now = Date.now()) =>
  Boolean(me.accepted) || now >= (me.late || game.selection_ends);
// Missions nobody has. A player choosing between two holds both, and lets go of
// the second if their time runs out.
function spareMissions(game: Row, players: Row[]) {
  const taken = new Set(players.map((p) => p.mission));
  const held = new Set(
    players.filter((p) => p.offer && !settled(game, p)).map((p) => p.offer),
  );
  const left = (game.missions as Mission[]).filter((m) => !taken.has(m.id));
  const spare = left.filter((m) => !held.has(m.id));
  if (!spare.length && left.length)
    throw new Refused(
      "Every spare mission is on hold while others choose. Try again in a minute.",
    );
  return spare;
}
const missionOf = (game: Row, id: number): Mission | undefined =>
  (game.missions as Mission[] | null)?.find((m) => m.id === id);
// Everyone who is going, and their place in the game if they have one.
export const roster = (game: Row, db = database()) =>
  db.all(
    `SELECT r.id guest,r.name,r.phone,r.answer,r.suit picked,r.phone=p.owner host,
      u.id,u.excluded,u.joined,u.seen,u.suit,u.rank,u.mission,u.changes,u.offer,u.accepted,u.late,u.claimed,u.outcome
     FROM responses r JOIN parties p ON p.id=r.party
     LEFT JOIN undercover_players u ON u.guest=r.id AND u.game=$2
     WHERE r.party=$1 AND (r.answer='Going' OR (u.rank IS NOT NULL)) ORDER BY r.name,r.id`,
    game.party,
    game.id,
  );
export const isPlaying = (row: Row) =>
  Boolean(row.id && !row.excluded && !row.host);
// Guests without a suit join whichever team is smallest.
function fillTeams(players: Row[]) {
  const sizes = Object.fromEntries(suitNames.map((s) => [s, 0]));
  for (const p of players) if (isSuit(p.picked)) sizes[p.picked]++;
  return shuffle(players.filter((p) => !isSuit(p.picked))).map((player) => {
    const least = Math.min(...suitNames.map((s) => sizes[s]));
    const suit = shuffle(suitNames.filter((s) => sizes[s] === least))[0];
    sizes[suit]++;
    return { player, suit };
  });
}
function sharedNames(players: Row[]) {
  const names = players.map((p) => p.name.trim().toLowerCase());
  return [...new Set(names.filter((n, i) => names.indexOf(n) !== i))].map(
    (name) =>
      players.find((p) => p.name.trim().toLowerCase() === name)!.name as string,
  );
}
// Only what makes dealing impossible. Otherwise the host starts whenever they
// like, and latecomers fill any empty team.
export function startProblems(rows: Row[]) {
  const players = rows.filter(isPlaying);
  const problems: string[] = [];
  if (!players.length) problems.push("Nobody has joined the lobby yet.");
  if (players.length > missions.length)
    problems.push(
      `There aren't enough missions for everyone. Leave out ${players.length - missions.length}.`,
    );
  const sizes = Object.fromEntries(suitNames.map((s) => [s, 0]));
  for (const p of players) if (isSuit(p.picked)) sizes[p.picked]++;
  for (const { suit } of fillTeams(players)) sizes[suit]++;
  for (const s of suitNames)
    if (sizes[s] > RULES.teamMax)
      problems.push(
        `${suits[s].label} has more than ${RULES.teamMax} players. Move some to another team.`,
      );
  return problems;
}
export async function start(game: Row, db: Db) {
  during(game, "LOBBY");
  const rows = await roster(game, db);
  const problems = startProblems(rows);
  if (problems.length) throw new Refused(problems[0]);
  const players = rows.filter(isPlaying);
  for (const { player, suit } of fillTeams(players)) {
    player.picked = suit;
    await db.all(
      "UPDATE responses SET suit=$1 WHERE id=$2",
      suit,
      player.guest,
    );
  }
  // Drops people who changed their reply. They can join again later, but anyone
  // the host left out stays left out.
  await db.all(
    "DELETE FROM undercover_players WHERE game=$1 AND NOT excluded AND NOT (id=ANY($2))",
    game.id,
    players.map((p) => p.id),
  );
  const deck = shuffle(missions);
  for (const suit of suitNames) {
    const team = shuffle(players.filter((p) => p.picked === suit));
    // Ace, King, Queen and Jack go first, then random numbers.
    const cards = [...ranks.slice(0, 4), ...shuffle(ranks.slice(4))];
    for (const [i, player] of team.entries())
      await db.all(
        "UPDATE undercover_players SET suit=$1,rank=$2,mission=$3 WHERE id=$4",
        suit,
        cards[i],
        deck.pop()!.id,
        player.id,
      );
  }
  const now = Date.now();
  await db.all(
    "UPDATE undercover_games SET status='STARTED',missions=$1,started=$2,opening_ends=$3,selection_ends=$4 WHERE id=$5",
    JSON.stringify(missions),
    now,
    now + RULES.openingMs,
    now + RULES.openingMs + RULES.selectionMs,
    game.id,
  );
}
// Deals in someone who arrives after the start.
export async function joinLate(game: Row, guest: number, db: Db) {
  const rows = await roster(game, db);
  const row = rows.find((r) => r.guest === guest);
  if (!row) throw new Refused("RSVP as Going to play.", 401);
  if (row.rank) return;
  if (!["OPENING", "MISSION_SELECTION", "ACTIVE"].includes(phaseOf(game)))
    throw new Refused("Gameplay has ended. You can still watch the reveal.");
  const players = rows.filter((r) => r.rank);
  const spare = spareMissions(game, players);
  if (!spare.length)
    throw new Refused("Every mission is taken. You can still watch.");
  const size = (s: string) => players.filter((p) => p.suit === s).length;
  const least = Math.min(...suitNames.map(size));
  const suit =
    isSuit(row.picked) && size(row.picked) < RULES.teamMax
      ? row.picked
      : shuffle(suitNames.filter((s) => size(s) === least))[0];
  const taken = players.filter((p) => p.suit === suit).map((p) => p.rank);
  const rank = [...ranks.slice(0, 4), ...shuffle(ranks.slice(4))].find(
    (r) => !taken.includes(r),
  )!;
  const now = Date.now();
  await db.all("UPDATE responses SET suit=$1 WHERE id=$2", suit, guest);
  await db.all(
    `INSERT INTO undercover_players(game,guest,joined,suit,rank,mission,late) VALUES($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT(game,guest) DO UPDATE SET excluded=false,suit=excluded.suit,rank=excluded.rank,mission=excluded.mission,late=excluded.late`,
    game.id,
    guest,
    now,
    suit,
    rank,
    spare[randomInt(spare.length)].id,
    Math.max(now, game.opening_ends) + RULES.selectionMs,
  );
  await publish(
    db,
    game,
    "joined",
    arrivals[randomInt(arrivals.length)],
    now + randomInt(RULES.delayMs[0], RULES.delayMs[1] + 1),
  );
}
export async function skipOpening(game: Row, db: Db) {
  during(game, "OPENING");
  const now = Date.now();
  await db.all(
    "UPDATE undercover_games SET opening_ends=$1,selection_ends=$2 WHERE id=$3",
    now,
    now + RULES.selectionMs,
    game.id,
  );
}
async function publish(
  db: Db,
  game: Row,
  kind: string,
  message: string,
  at: number,
  suit: string | null = null,
) {
  await db.all(
    "INSERT INTO undercover_activity(game,kind,suit,message,publish) VALUES($1,$2,$3,$4,$5)",
    game.id,
    kind,
    suit,
    message,
    at,
  );
}
// Returns when it will appear, so milestones can follow it.
async function report(db: Db, game: Row, me: Row, kind: Kind) {
  const last = await db.get(
    "SELECT message FROM undercover_activity WHERE game=$1 AND kind=$2 ORDER BY id DESC LIMIT 1",
    game.id,
    kind,
  );
  const fresh = templates[kind].filter((t) => !last?.message.endsWith(t));
  const at = Date.now() + randomInt(RULES.delayMs[0], RULES.delayMs[1] + 1);
  await publish(
    db,
    game,
    kind,
    `The ${agentName(me.rank, me.suit)} ${fresh[randomInt(fresh.length)]}`,
    at,
    me.suit,
  );
  return at;
}
// After asking for a change, the choice says which of the two to keep.
export async function accept(game: Row, me: Row, choice: unknown, db: Db) {
  during(game, "MISSION_SELECTION", "ACTIVE");
  if (settled(game, me)) {
    if (choice === undefined || choice === me.mission) return;
    throw new Refused(
      me.accepted
        ? "Your mission is already final."
        : "Time ran out, so you kept your first mission.",
    );
  }
  const mission = choice ?? me.mission;
  if (mission !== me.mission && (!me.offer || mission !== me.offer))
    throw new Refused("Choose one of your two missions.", 400);
  await db.all(
    "UPDATE undercover_players SET accepted=$1,mission=$2,offer=NULL WHERE id=$3",
    Date.now(),
    mission,
    me.id,
  );
  if (!me.late)
    await report(db, game, me, mission === me.mission ? "accepted" : "changed");
}
export async function swap(game: Row, me: Row, db: Db) {
  during(game, "MISSION_SELECTION", "ACTIVE");
  if (settled(game, me)) throw new Refused("Your mission is already final.");
  // A double tap.
  if (me.offer) return;
  if (me.changes >= RULES.changes)
    throw new Refused("You've already changed your mission once.");
  const spare = spareMissions(
    game,
    await db.all(
      "SELECT mission,offer,accepted,late FROM undercover_players WHERE game=$1 AND rank IS NOT NULL",
      game.id,
    ),
  );
  if (!spare.length) throw new Refused("There are no spare missions left.");
  await db.all(
    "UPDATE undercover_players SET offer=$1,changes=changes+1 WHERE id=$2",
    spare[randomInt(spare.length)].id,
    me.id,
  );
}
export async function claim(game: Row, me: Row, db: Db) {
  during(game, "MISSION_SELECTION", "ACTIVE");
  if (!settled(game, me)) throw new Refused("Accept your mission first.");
  if (me.claimed) return;
  await db.all(
    "UPDATE undercover_players SET claimed=$1 WHERE id=$2",
    Date.now(),
    me.id,
  );
  const at = await report(db, game, me, "claimed");
  const count = (await db.get(
    "SELECT count(*) total,count(claimed) claimed FROM undercover_players WHERE game=$1 AND rank IS NOT NULL",
    game.id,
  ))!;
  const [total, claimed] = [Number(count.total), Number(count.claimed)];
  if (claimed === Math.ceil(total / 2) && total >= 8)
    await milestone(
      db,
      game,
      "Half the room has submitted a completion claim.",
      at + 8000,
    );
}
// Each milestone is news once, even if it happens again.
async function milestone(db: Db, game: Row, text: string, at: number) {
  const told = await db.get(
    "SELECT 1 FROM undercover_activity WHERE game=$1 AND message=$2",
    game.id,
    text,
  );
  if (!told) await publish(db, game, "milestone", text, at);
}
export async function guess(
  game: Row,
  me: Row,
  target: unknown,
  mission: unknown,
  db: Db,
) {
  if (typeof target !== "number" || typeof mission !== "number")
    throw new Refused("Choose a guest and a mission.", 400);
  const mine = await db.all(
    "SELECT target,mission FROM undercover_guesses WHERE game=$1 AND accuser=$2",
    game.id,
    me.id,
  );
  // The same guess sent twice, such as after a dropped connection.
  if (mine.some((g) => g.target === target && g.mission === mission)) return;
  during(game, "ACTIVE");
  if (!settled(game, me)) throw new Refused("Accept your mission first.");
  if (mine.length >= RULES.guesses) throw new Refused("You're out of guesses.");
  if (target === me.id) throw new Refused("You can't accuse yourself.");
  if (mine.some((g) => g.target === target))
    throw new Refused("You've already accused this guest.");
  if (mission === me.mission)
    throw new Refused("That's your own mission, so nobody else has it.");
  const suspect = await db.get(
    "SELECT * FROM undercover_players WHERE id=$1 AND game=$2",
    target,
    game.id,
  );
  // A mission that can still change isn't fair game yet.
  if (!suspect?.rank || !settled(game, suspect) || !missionOf(game, mission))
    throw new Refused("Choose a guest and a mission.", 400);
  await db.all(
    "INSERT INTO undercover_guesses(game,accuser,target,mission,at) VALUES($1,$2,$3,$4,$5)",
    game.id,
    me.id,
    target,
    mission,
    Date.now(),
  );
  const at = await report(
    db,
    game,
    me,
    mine.length + 1 === RULES.guesses ? "final" : "accused",
  );
  const count = (await db.get(
    "SELECT count(*) total,count(*) FILTER (WHERE target=$2) target FROM undercover_guesses WHERE game=$1",
    game.id,
    target,
  ))!;
  for (const text of [
    accusationsMade[Number(count.total)],
    accusationsReceived[Number(count.target)],
  ])
    if (text) await milestone(db, game, text, at + 8000);
}
export async function announce(game: Row, text: unknown, db: Db) {
  const message = typeof text === "string" ? text.trim() : "";
  if (!message || message.length > 140)
    throw new Refused("Write a message of up to 140 characters.", 400);
  during(game, "LOBBY", "MISSION_SELECTION", "ACTIVE", "VERIFICATION");
  await publish(db, game, "host", message, Date.now());
}
export async function verify(
  game: Row,
  player: unknown,
  outcome: unknown,
  host: string,
  db: Db,
) {
  during(game, "MISSION_SELECTION", "ACTIVE", "VERIFICATION");
  if (!["", "approved", "incomplete", "false"].includes(outcome as string))
    throw new Refused("Invalid decision.", 400);
  const row = await db.get(
    "SELECT id,claimed,outcome FROM undercover_players WHERE id=$1 AND game=$2",
    player,
    game.id,
  );
  if (!row?.claimed) throw new Refused("This guest hasn't made a claim.");
  if (row.outcome === outcome) return;
  await db.all(
    "UPDATE undercover_players SET outcome=$1 WHERE id=$2",
    outcome,
    row.id,
  );
  await db.all(
    "INSERT INTO undercover_audit(game,player,before,after,host,at) VALUES($1,$2,$3,$4,$5,$6)",
    game.id,
    row.id,
    row.outcome,
    outcome,
    host,
    Date.now(),
  );
}
export async function setEnd(game: Row, minutes: unknown, db: Db) {
  during(game, "MISSION_SELECTION", "ACTIVE");
  if (minutes === null) {
    await db.all("UPDATE undercover_games SET ends=NULL WHERE id=$1", game.id);
    return;
  }
  if (
    typeof minutes !== "number" ||
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > 600
  )
    throw new Refused("Choose between 1 and 600 minutes.", 400);
  const ends = Date.now() + minutes * 60000;
  if (ends < game.selection_ends + 60000)
    throw new Refused("Leave time to play after mission selection ends.");
  await db.all(
    "UPDATE undercover_games SET ends=$1 WHERE id=$2",
    ends,
    game.id,
  );
}
export async function close(game: Row, db: Db) {
  during(game, "MISSION_SELECTION", "ACTIVE");
  await db.all(
    "UPDATE undercover_games SET status='VERIFICATION',closed=$1 WHERE id=$2",
    Date.now(),
    game.id,
  );
}
export async function finalise(game: Row, db: Db) {
  during(game, "VERIFICATION");
  const rows = (await roster(game, db)).filter((r) => r.rank);
  const waiting = rows.filter((r) => r.claimed && !r.outcome).length;
  if (waiting)
    throw new Refused(
      `Decide on ${waiting === 1 ? "the last claim" : waiting + " more claims"} first.`,
    );
  const guesses = await db.all(
    "SELECT id,accuser,target,mission FROM undercover_guesses WHERE game=$1 ORDER BY id",
    game.id,
  );
  const results = finish(
    rows
      .map((r) => ({
        id: r.id as number,
        name: r.name as string,
        suit: r.suit as Suit,
        rank: r.rank as string,
        mission: missionOf(game, r.mission)!,
        outcome: r.outcome as Outcome,
        claimed: r.claimed as number | null,
      }))
      .sort((a, b) => a.id - b.id),
    guesses.map((g) => ({
      id: g.id,
      accuser: g.accuser,
      target: g.target,
      mission: g.mission,
      title: missionOf(game, g.mission)!.title,
    })),
  );
  const now = Date.now();
  await db.all(
    "UPDATE undercover_games SET status='REVEAL',closed=coalesce(closed,ends),finalised=$1,step=0,version=version+1,results=$2 WHERE id=$3",
    now,
    JSON.stringify(results),
    game.id,
  );
}
export async function moveReveal(
  game: Row,
  move: unknown,
  version: unknown,
  db: Db,
) {
  during(game, "REVEAL");
  // A second tap on the same button arrives with an old version.
  if (version !== game.version) return;
  const { steps } = game.results as Results;
  let step = game.step as number;
  if (move === "next") step++;
  else if (move === "back") step = Math.max(0, step - 1);
  else if (move === "skip") {
    const { section } = steps[step];
    while (step < steps.length && steps[step].section === section) step++;
  } else if (move !== "replay") throw new Refused("Invalid change.", 400);
  if (step >= steps.length)
    await db.all(
      "UPDATE undercover_games SET status='COMPLETED',completed=$1,version=version+1 WHERE id=$2",
      Date.now(),
      game.id,
    );
  else
    await db.all(
      "UPDATE undercover_games SET step=$1,version=version+1 WHERE id=$2",
      step,
      game.id,
    );
}
export async function reset(game: Row, db: Db) {
  await db.all(
    "UPDATE undercover_games SET status='ARCHIVED' WHERE id=$1",
    game.id,
  );
}
// A reset game keeps its results, unless it never got as far as having any.
const PAST = "party=$1 AND status='ARCHIVED' AND results IS NOT NULL";
export async function pastGames(party: string, db = database()) {
  const rows = await db.all(
    `SELECT id,finalised,results->'teams' teams,jsonb_array_length(results->'players') players FROM undercover_games WHERE ${PAST} ORDER BY finalised DESC`,
    party,
  );
  return rows.map((r) => ({
    id: r.id as string,
    at: r.finalised as number,
    players: Number(r.players),
    winners: (r.teams as Results["teams"])
      .filter((t) => t.place === 1)
      .map((t) => t.suit),
  }));
}
export type PastGame = Awaited<ReturnType<typeof pastGames>>[number];
export async function pastGame(party: string, id: string, db = database()) {
  const game = await db.get(
    `SELECT id,finalised,results FROM undercover_games WHERE ${PAST} AND id=$2`,
    party,
    id,
  );
  if (!game) throw new Refused("These results aren't here anymore.", 404);
  return game;
}
export const pastView = (game: Row, me?: Row) => ({
  at: game.finalised as number,
  me: me?.id as number | undefined,
  results: outcomeOf(game),
});
export type PastState = ReturnType<typeof pastView>;
// Guests who played keep access to the results, whatever they reply later.
export const playedBefore = async (party: string, guest: Row, db: Db) =>
  Boolean(
    await db.get(
      `SELECT 1 FROM undercover_players WHERE guest=$2 AND rank IS NOT NULL AND game IN (SELECT id FROM undercover_games WHERE ${PAST})`,
      party,
      guest.id,
    ),
  );
export async function forget(party: string, id: unknown, db: Db) {
  const game = await pastGame(party, String(id), db);
  for (const table of ["players", "guesses", "activity", "audit"])
    await db.all(`DELETE FROM undercover_${table} WHERE game=$1`, game.id);
  await db.all("DELETE FROM undercover_games WHERE id=$1", game.id);
}
// Published messages only, newest first.
async function ticker(game: Row, limit: number, db: Db): Promise<Message[]> {
  const now = Date.now();
  const until = Math.min(now, game.closed || Infinity, game.ends || Infinity);
  const rows = await db.all(
    "SELECT id,kind,suit,message,publish FROM undercover_activity WHERE game=$1 AND publish<=CASE WHEN kind='host' THEN $2::float8 ELSE $3::float8 END ORDER BY publish DESC,id DESC LIMIT $4",
    game.id,
    now,
    until,
    limit,
  );
  const timed = !game.ends
    ? []
    : deadlines
        .map(([minutes, message]) => ({
          id: "t" + minutes,
          kind: "time",
          suit: null,
          message,
          publish: game.ends - minutes * 60000,
        }))
        .filter((t) => t.publish <= until && t.publish > game.selection_ends);
  return [...rows, ...timed]
    .sort((a, b) => b.publish - a.publish)
    .slice(0, limit)
    .map((r) => ({
      id: String(r.id),
      text: r.message,
      kind: r.kind,
      ...(r.suit ? { suit: r.suit } : {}),
    }));
}
// Counts what the ticker has published, so totals don't give anyone away.
async function publicCounts(game: Row, db: Db) {
  const row = (await db.get(
    "SELECT count(*) FILTER (WHERE kind='claimed') claims,count(*) FILTER (WHERE kind IN ('accused','final')) accusations FROM undercover_activity WHERE game=$1 AND publish<=$2",
    game.id,
    Date.now(),
  ))!;
  return { claims: Number(row.claims), accusations: Number(row.accusations) };
}
const clock = (game: Row) => ({
  now: Date.now(),
  phase: phaseOf(game),
  started: game.started,
  openingEnds: game.opening_ends,
  selectionEnds: game.selection_ends,
  ends: game.ends,
});
function presentation(game: Row) {
  if (phaseOf(game) !== "REVEAL") return null;
  // Later steps never leave the server early.
  return {
    step: (game.results as Results).steps[game.step],
    version: game.version as number,
  };
}
function outcomeOf(game: Row) {
  const { players, teams, guesses, awards } = game.results as Results;
  return { players, teams, guesses, awards };
}
const finalResults = (game: Row) =>
  phaseOf(game) === "COMPLETED" ? outcomeOf(game) : null;
// Not looked up while people play, when every phone asks every few seconds.
const between = (phase: Phase) => phase === "LOBBY" || phase === "COMPLETED";
const playerCount = async (game: Row, db: Db) =>
  Number(
    (await db.get(
      "SELECT count(*) total FROM undercover_players u JOIN responses r ON r.id=u.guest WHERE u.game=$1 AND NOT u.excluded AND (u.rank IS NOT NULL OR r.answer='Going') AND NOT ($2 AND u.late IS NOT NULL)",
      game.id,
      // Arrivals don't add cards to an opening that is already playing.
      phaseOf(game) === "OPENING",
    ))!.total,
  );
export async function guestView(
  game: Row,
  me: Row | undefined,
  host: boolean,
  db = database(),
) {
  const phase = phaseOf(game);
  const playing = Boolean(me?.rank);
  const final =
    playing &&
    (settled(game, me!) || !["MISSION_SELECTION", "ACTIVE"].includes(phase));
  const guesses = playing
    ? await db.all(
        "SELECT r.name,g.target,g.mission FROM undercover_guesses g JOIN undercover_players u ON u.id=g.target JOIN responses r ON r.id=u.guest WHERE g.game=$1 AND g.accuser=$2 ORDER BY g.id",
        game.id,
        me!.id,
      )
    : [];
  return {
    ...clock(game),
    host,
    joined: Boolean(me && !me.excluded),
    excluded: Boolean(me?.excluded),
    playing,
    players: await playerCount(game, db),
    // Nothing about the assignment is sent before the opening has finished.
    me:
      playing && phase !== "OPENING"
        ? {
            id: me!.id,
            rank: me!.rank,
            suit: me!.suit,
            mission: missionOf(game, me!.mission),
            // The second mission, while they choose between two.
            offer: me!.offer && !final ? missionOf(game, me!.offer) : undefined,
            accepted: final,
            chooseBy: (me!.late || game.selection_ends) as number,
            changesLeft: RULES.changes - me!.changes,
            claimed: Boolean(me!.claimed),
            guessesLeft: RULES.guesses - guesses.length,
            guesses: guesses.map((g) => ({
              target: g.target,
              name: g.name,
              number: g.mission,
              mission: missionOf(game, g.mission)!.title,
            })),
          }
        : null,
    directory:
      final && (phase === "ACTIVE" || phase === "VERIFICATION")
        ? game.missions
        : null,
    ticker: await ticker(game, 8, db),
    reveal: presentation(game),
    results: finalResults(game),
    past: between(phase) || !playing ? await pastGames(game.party, db) : [],
  };
}
export type GuestState = Awaited<ReturnType<typeof guestView>>;
// Names are only sent to a player who is making an accusation.
export async function suspects(game: Row, me: Row, db = database()) {
  during(game, "ACTIVE");
  if (!settled(game, me)) throw new Refused("Accept your mission first.");
  const rows = (
    await db.all(
      "SELECT u.id,u.accepted,u.late,r.name FROM undercover_players u JOIN responses r ON r.id=u.guest WHERE u.game=$1 AND u.id<>$2 AND u.rank IS NOT NULL ORDER BY lower(r.name)",
      game.id,
      me.id,
    )
  ).filter((r) => settled(game, r));
  const mine = await db.all(
    "SELECT target FROM undercover_guesses WHERE game=$1 AND accuser=$2",
    game.id,
    me.id,
  );
  if (mine.length >= RULES.guesses) throw new Refused("You're out of guesses.");
  return rows.map((r) => ({
    id: r.id as number,
    name: r.name as string,
    used: mine.some((m) => m.target === r.id),
  }));
}
export async function hostView(game: Row, title: string, db = database()) {
  const phase = phaseOf(game);
  const now = Date.now();
  const rows = await roster(game, db);
  const total = await db.get(
    "SELECT count(*) total FROM undercover_guesses WHERE game=$1",
    game.id,
  );
  const results = game.results as Results | null;
  return {
    ...clock(game),
    title,
    // What party view shows: nothing here may give a secret away.
    players: await playerCount(game, db),
    names:
      phase === "OPENING"
        ? rows
            .filter((r) => r.rank && !r.late)
            .sort((a, b) => a.id - b.id)
            .map((r) => r.name as string)
        : null,
    counts: await publicCounts(game, db),
    teams: finalResults(game)?.teams || null,
    problems: phase === "LOBBY" ? startProblems(rows) : [],
    // Worth fixing, but they don't hold up the game.
    sharedNames: sharedNames(
      rows.filter((r) => (phase === "LOBBY" ? isPlaying(r) : r.rank)),
    ),
    guesses: Number(total!.total),
    people: rows.map((r) => ({
      guest: r.guest as number,
      id: r.id as number | null,
      name: r.name as string,
      phone: r.phone as string,
      host: Boolean(r.host),
      playing: phase === "LOBBY" ? isPlaying(r) : Boolean(r.rank),
      online: now - (r.seen || 0) < 45000,
      suit: (r.suit || r.picked || "") as string,
      rank: (r.rank || "") as string,
      mission: r.mission ? missionOf(game, r.mission) : undefined,
      accepted: Boolean(r.rank) && settled(game, r, now),
      changed: r.changes > 0,
      claimed: r.claimed as number | null,
      outcome: (r.outcome || "") as Outcome,
    })),
    ticker: await ticker(game, 6, db),
    reveal:
      phase === "REVEAL" && results
        ? {
            at: game.step + 1,
            of: results.steps.length,
            ...presentation(game)!,
          }
        : null,
    past: between(phase) ? await pastGames(game.party, db) : [],
  };
}
export type HostState = Awaited<ReturnType<typeof hostView>>;

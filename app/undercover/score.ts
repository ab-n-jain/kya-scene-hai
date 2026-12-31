// Pure scoring, awards and the reveal script. The server is the only caller, and
// browsers get one reveal step at a time.
import { Suit, suitNames, suits } from "../suits";
import { agentName, Mission, Outcome, ranks, RULES } from "./rules";
export type Player = {
  id: number;
  name: string;
  suit: Suit;
  rank: string;
  mission: Mission;
  outcome: Outcome;
  claimed: number | null;
};
// In the order they were made.
export type Guess = {
  id: number;
  accuser: number;
  target: number;
  mission: number;
  title?: string;
};
export type Scored = Player & {
  correct: number;
  wrong: number;
  hits: number; // Correct accusations received
  misses: number; // Incorrect accusations received
  missionScore: number;
  guessScore: number;
  penalty: number;
  total: number;
  place: number;
};
export type Team = {
  suit: Suit;
  size: number;
  total: number;
  average: number;
  approved: number;
  unseen: number;
  exposed: number;
  falseClaims: number;
  correct: number;
  wrong: number;
  place: number;
};
export type Agent = Pick<Scored, "id" | "name" | "suit" | "rank">;
export type Judged = Guess & {
  right: boolean;
  friendly: boolean;
  // Whether this accusation is the one that cost its target points.
  first: boolean;
};
export type Award = {
  key: string;
  title: string;
  line: string;
  winners: (Agent & {
    mission: Mission;
    outcome: Outcome;
    total: number;
    fact: string;
  })[];
};
export type Step = { section: string; label: string } & (
  | { kind: "title"; lines: string[] }
  | { kind: "stat"; value: number; suffix?: string; text: string }
  | { kind: "gather"; names: string[] }
  | { kind: "teams"; shown: { suit: Suit; agents: Agent[] }[]; sizes: number[] }
  | { kind: "inside"; from: Agent; to: Agent; first: boolean }
  | {
      kind: "spotlight";
      title: string;
      line: string;
      agents: Agent[];
      suits?: Suit[];
      facts: string[];
      // Who caught which teammates.
      shots?: { by: string; hit: string[] }[];
    }
  | { kind: "award"; award: Award }
  | { kind: "finalists"; joint: boolean; teams?: Suit[] }
  | { kind: "winner"; teams: Team[] }
  | {
      kind: "winners";
      agents: (Agent & { total: number; outcome: Outcome })[];
    }
);
export type Results = {
  players: Scored[];
  teams: Team[];
  guesses: Judged[];
  awards: Award[];
  steps: Step[];
};
const plural = (n: number, one: string, many = one + "s") =>
  `${n} ${n === 1 ? one : many}`;
export function judge(players: Player[], guesses: Guess[]): Judged[] {
  const by = new Map(players.map((p) => [p.id, p]));
  const exposed = new Set<number>();
  return guesses.map((g) => {
    const target = by.get(g.target)!;
    const right = target.mission.id === g.mission;
    const first = right && !exposed.has(g.target);
    if (right) exposed.add(g.target);
    return {
      ...g,
      right,
      first,
      friendly: right && by.get(g.accuser)!.suit === target.suit,
    };
  });
}
export function scorePlayers(players: Player[], guesses: Judged[]): Scored[] {
  const scored = players.map((p) => {
    const made = guesses.filter((g) => g.accuser === p.id);
    const got = guesses.filter((g) => g.target === p.id);
    const correct = made.filter((g) => g.right).length;
    const wrong = made.length - correct;
    const hits = got.filter((g) => g.right).length;
    const missionScore =
      p.outcome === "approved"
        ? RULES.completed
        : p.outcome === "false"
          ? RULES.falseClaim
          : 0;
    const guessScore = correct * RULES.correct + wrong * RULES.wrong;
    const penalty = hits ? RULES.exposed : 0;
    return {
      ...p,
      correct,
      wrong,
      hits,
      misses: got.length - hits,
      missionScore,
      guessScore,
      penalty,
      total: missionScore + guessScore + penalty,
      place: 0,
    };
  });
  for (const p of scored)
    p.place = 1 + scored.filter((o) => o.total > p.total).length;
  return scored.sort((a, b) => a.place - b.place || a.id - b.id);
}
// Compares a/b with c/d without rounding.
const ratio = (a: number, b: number, c: number, d: number) =>
  a * (d || 1) - c * (b || 1);
export function compareTeams(a: Team, b: Team) {
  return (
    ratio(b.total, b.size, a.total, a.size) ||
    ratio(b.approved, b.size, a.approved, a.size) ||
    ratio(b.unseen, b.size, a.unseen, a.size) ||
    ratio(b.correct, b.correct + b.wrong, a.correct, a.correct + a.wrong)
  );
}
export function scoreTeams(players: Scored[]): Team[] {
  const teams = suitNames
    .map((suit) => {
      const team = players.filter((p) => p.suit === suit);
      const sum = (pick: (p: Scored) => number | boolean) =>
        team.reduce((n, p) => n + Number(pick(p)), 0);
      const total = sum((p) => p.total);
      return {
        suit,
        size: team.length,
        total,
        average: team.length ? total / team.length : 0,
        approved: sum((p) => p.outcome === "approved"),
        unseen: sum((p) => p.outcome === "approved" && !p.hits),
        exposed: sum((p) => p.hits > 0),
        falseClaims: sum((p) => p.outcome === "false"),
        correct: sum((p) => p.correct),
        wrong: sum((p) => p.wrong),
        place: 0,
      };
    })
    .filter((t) => t.size);
  for (const t of teams)
    t.place = 1 + teams.filter((o) => compareTeams(o, t) < 0).length;
  return teams.sort((a, b) => a.place - b.place);
}
const agent = ({ id, name, suit, rank }: Agent): Agent => ({
  id,
  name,
  suit,
  rank,
});
// Everyone tied for the highest value, if it reaches the minimum.
function best<T>(list: T[], value: (item: T) => number, minimum = -Infinity) {
  const top = Math.max(...list.map(value));
  return list.length && top >= minimum
    ? list.filter((item) => value(item) === top)
    : [];
}
export function giveAwards(players: Scored[]): Award[] {
  const done = players.filter((p) => p.outcome === "approved");
  const make = (
    key: string,
    title: string,
    line: string,
    winners: Scored[],
    fact: (p: Scored) => string,
  ): Award => ({
    key,
    title,
    line,
    winners: winners.map((p) => ({
      ...agent(p),
      mission: p.mission,
      outcome: p.outcome,
      total: p.total,
      fact: fact(p),
    })),
  });
  return [
    make(
      "ghost",
      "The Ghost",
      "Mission done. Not one accusation.",
      done.filter((p) => !p.hits && !p.misses),
      () => "Nobody ever suspected them.",
    ),
    make(
      "disguise",
      "The Master of Disguise",
      "Everyone suspected them. Nobody got it right.",
      best(
        done.filter((p) => !p.hits),
        (p) => p.misses,
        1,
      ),
      (p) => `Accused ${plural(p.misses, "time")}. Nobody guessed correctly.`,
    ),
    make(
      "theorist",
      "The Conspiracy Theorist",
      "So many theories. So little evidence.",
      best(players, (p) => p.wrong, 1),
      (p) => plural(p.wrong, "wrong guess", "wrong guesses") + ".",
    ),
    make(
      "book",
      "The Open Book",
      "Subtlety was never the plan.",
      best(players, (p) => p.hits, 1),
      (p) => `Uncovered by ${plural(p.hits, "player")}.`,
    ),
    make(
      "legend",
      "The Last-Minute Legend",
      "Cutting it fine, but it counts.",
      best(done, (p) => p.claimed || 0, 1),
      () => "The last successful claim of the night.",
    ),
    make(
      "sherlock",
      "Sherlock Holmes",
      "They saw right through you.",
      best(players, (p) => p.correct, 1),
      (p) => plural(p.correct, "correct accusation") + ".",
    ),
    make(
      "goat",
      "The GOAT",
      "The highest score of the night.",
      best(players, (p) => p.total),
      () => "The best agent in the room.",
    ),
  ].filter((a) => a.winners.length);
}
const memberOrder = (a: Agent, b: Agent) => {
  // Numbers first, then Jack, Queen, King and Ace.
  const at = (r: string) => {
    const i = ranks.indexOf(r);
    return i < 4 ? 100 - i : i;
  };
  return at(a.rank) - at(b.rank);
};
function betrayals(players: Scored[], guesses: Judged[]): Step[] {
  const by = new Map(players.map((p) => [p.id, p]));
  const section = "The Betrayals";
  const friendly = guesses.filter((g) => g.friendly);
  const steps: Step[] = [];
  const spotlight = (
    title: string,
    line: string,
    agents: Agent[],
    facts: string[],
    teams?: Suit[],
    shots?: { by: string; hit: string[] }[],
  ) =>
    steps.push({
      section,
      label: title,
      kind: "spotlight",
      title,
      line,
      agents: agents.map(agent),
      facts,
      suits: teams,
      shots,
    });
  if (!friendly.length)
    steps.push({
      section,
      label: "Surprisingly loyal",
      kind: "title",
      lines: ["Surprisingly loyal.", "Nobody exposed a teammate."],
    });
  else {
    // The ones that cost a teammate points are the better stories.
    for (const g of [...friendly]
      .sort((a, b) => Number(b.first) - Number(a.first) || a.id - b.id)
      .slice(0, 2))
      steps.push({
        section,
        label: "An inside job",
        kind: "inside",
        from: agent(by.get(g.accuser)!),
        to: agent(by.get(g.target)!),
        first: g.first,
      });
    const count = (p: Scored) =>
      friendly.filter((g) => g.accuser === p.id).length;
    const traitors = best(players, count, 1);
    spotlight(
      traitors.length > 1 ? "The Traitors" : "The Traitor",
      "Uncovered the most teammates",
      traitors,
      [],
      undefined,
      traitors.map((p) => ({
        by: p.name,
        hit: friendly
          .filter((g) => g.accuser === p.id)
          .map((g) => by.get(g.target)!.name),
      })),
    );
    const pairs = friendly.filter(
      (g) =>
        g.accuser < g.target &&
        friendly.some((o) => o.accuser === g.target && o.target === g.accuser),
    );
    for (const g of pairs.slice(0, 1))
      spotlight(
        "Civil War",
        "These teammates uncovered each other",
        [by.get(g.accuser)!, by.get(g.target)!],
        [],
      );
    const worst = best(
      suitNames.map((suit) => ({
        suit,
        n: friendly.filter((g) => by.get(g.target)!.suit === suit).length,
        size: players.filter((p) => p.suit === suit).length,
      })),
      (t) => t.n,
      1,
    );
    spotlight(
      "Self Destruction",
      "The most friendly fire",
      [],
      worst.map(
        (t) =>
          `${suits[t.suit].label}: ${plural(t.n, "incident")} in a team of ${t.size}`,
      ),
      worst.map((t) => t.suit),
    );
  }
  const enemies = best(players, (p) => p.hits + p.misses, 2);
  if (enemies.length)
    spotlight(
      enemies.length > 1 ? "Public Enemies" : "Public Enemy",
      "The most accused in the room",
      enemies,
      [plural(enemies[0].hits + enemies[0].misses, "accusation") + " each"].map(
        (t) => (enemies.length > 1 ? t : t.replace(" each", "")),
      ),
    );
  return steps;
}
export function finish(list: Player[], raw: Guess[]): Results {
  const guesses = judge(list, raw);
  const players = scorePlayers(list, guesses);
  const teams = scoreTeams(players);
  const awards = giveAwards(players);
  const count = (test: (p: Scored) => boolean) => players.filter(test).length;
  const right = guesses.filter((g) => g.right).length;
  const stats: [number, string, string?][] = [
    [players.length, "agents deployed"],
    [count((p) => p.outcome === "approved"), "missions accomplished"],
    [
      count((p) => p.outcome === "" || p.outcome === "incomplete"),
      "missions left incomplete",
    ],
    [count((p) => p.outcome === "false"), "false claims"],
    [guesses.length, "accusations made"],
    [right, "correct accusations"],
    [guesses.length - right, "incorrect accusations"],
    [
      guesses.length ? Math.round((right / guesses.length) * 100) : 0,
      "guessing accuracy",
      "%",
    ],
    [count((p) => !p.hits), "agents never uncovered"],
    [guesses.filter((g) => g.friendly).length, "incidents of friendly fire"],
  ];
  const groups = suitNames
    .map((suit) => ({
      suit,
      agents: players
        .filter((p) => p.suit === suit)
        .map(agent)
        .sort(memberOrder),
    }))
    .filter((g) => g.agents.length)
    .sort(
      (a, b) =>
        ["hearts", "diamonds", "clubs", "spades"].indexOf(a.suit) -
        ["hearts", "diamonds", "clubs", "spades"].indexOf(b.suit),
    );
  const sizes = groups.map((g) => g.agents.length);
  const winning = teams.filter((t) => t.place === 1);
  const steps: Step[] = [
    {
      section: "The Debrief",
      label: "The game is over",
      kind: "title",
      lines: ["The game is over.", "Let's see what you've been up to."],
    },
    ...stats
      .filter(([value]) => value)
      .map(([value, text, suffix]): Step => ({
        section: "The Debrief",
        label: `${value}${suffix || ""} ${text}`,
        kind: "stat",
        value,
        text,
        suffix,
      })),
    {
      section: "The House of Cards",
      label: "The cards return",
      kind: "gather",
      names: [...players].sort((a, b) => a.id - b.id).map((p) => p.name),
    },
    {
      section: "The House of Cards",
      label: "The secret teams",
      kind: "teams",
      shown: [],
      sizes,
    },
    ...groups.map((g, i): Step => ({
      section: "The House of Cards",
      label: `Team ${suits[g.suit].label}`,
      kind: "teams",
      shown: groups.slice(0, i + 1),
      sizes,
    })),
    ...betrayals(players, guesses),
    ...awards.map((award): Step => ({
      section: "Hall of Fame",
      label: award.title,
      kind: "award",
      award,
    })),
    {
      section: "The Royal Flush",
      label: "The finalists",
      kind: "finalists",
      joint: winning.length > 1,
      teams: groups.map((g) => g.suit),
    },
    {
      section: "The Royal Flush",
      label: "The winning team",
      kind: "winner",
      teams: winning,
    },
    {
      section: "The Royal Flush",
      label: "The winning agents",
      kind: "winners",
      agents: players
        .filter((p) => winning.some((t) => t.suit === p.suit))
        .map((p) => ({ ...agent(p), total: p.total, outcome: p.outcome })),
    },
  ];
  return { players, teams, guesses, awards, steps };
}
export { agentName };

import { test, expect } from "@playwright/test";
import {
  finish,
  Guess,
  judge,
  Player,
  scorePlayers,
  scoreTeams,
} from "../app/undercover/score";
import { missions } from "../app/undercover/missions";
import { Outcome } from "../app/undercover/rules";
import { Suit } from "../app/suits";
const player = (
  id: number,
  suit: Suit = "hearts",
  outcome: Outcome = "",
  claimed: number | null = null,
): Player => ({
  id,
  name: "P" + id,
  suit,
  rank: String(id),
  mission: missions[id],
  outcome,
  claimed: claimed ?? (outcome ? id : null),
});
let n = 0;
const guess = (accuser: number, target: number, right: boolean): Guess => ({
  id: ++n,
  accuser,
  target,
  mission: right ? target + 1 : 31,
});
const total = (
  outcome: Outcome,
  right: number,
  wrong: number,
  seen: number,
) => {
  const all = Array.from({ length: 12 }, (_, i) =>
    player(i, i % 2 ? "clubs" : "hearts", i ? "" : outcome),
  );
  const guesses = [
    ...Array.from({ length: right }, (_, i) => guess(0, i + 1, true)),
    ...Array.from({ length: wrong }, (_, i) => guess(0, right + i + 1, false)),
    ...Array.from({ length: seen }, (_, i) => guess(i + 1, 0, true)),
  ];
  return scorePlayers(all, judge(all, guesses)).find((p) => p.id === 0)!.total;
};
test("scores match every example in the brief", () => {
  expect(missions).toHaveLength(31);
  expect(new Set(missions.map((m) => m.title)).size).toBe(31);
  for (const [outcome, right, wrong, seen, expected] of [
    ["approved", 3, 0, 0, 9],
    ["approved", 3, 0, 1, 7],
    ["approved", 2, 1, 0, 5],
    ["approved", 1, 1, 1, 1],
    ["approved", 0, 3, 1, -5],
    ["", 3, 0, 0, 6],
    ["incomplete", 0, 3, 1, -8],
    ["false", 0, 3, 1, -9],
    ["false", 0, 0, 0, -1],
    ["", 0, 0, 0, 0],
    // Being uncovered costs the same however often it happens.
    ["approved", 0, 0, 10, 1],
  ] as [Outcome, number, number, number, number][])
    expect(total(outcome, right, wrong, seen)).toBe(expected);
});
test("friendly fire scores normally and only the first hit costs points", () => {
  const all = [player(0), player(1), player(2, "clubs")];
  const list = judge(all, [
    guess(2, 0, true),
    guess(1, 0, true),
    guess(1, 2, false),
  ]);
  expect(list.map((g) => [g.friendly, g.first])).toEqual([
    [false, true],
    [true, false],
    [false, false],
  ]);
  const by = Object.fromEntries(
    scorePlayers(all, list).map((p) => [p.id, p.total]),
  );
  expect(by).toEqual({ 0: -2, 1: 0, 2: 2 });
});
test("teams rank on exact averages, tiebreakers, then share", () => {
  const rank = (all: Player[], guesses: Guess[] = []) =>
    scoreTeams(scorePlayers(all, judge(all, guesses))).map((t) => [
      t.suit,
      t.place,
    ]);
  // 1/3 of a team against 2/6 of another is an exact tie.
  expect(
    rank([
      player(0, "hearts", "approved"),
      player(1, "hearts"),
      player(2, "hearts"),
      player(3, "clubs", "approved"),
      player(4, "clubs", "approved"),
      ...[5, 6, 7, 8].map((i) => player(i, "clubs")),
    ]),
  ).toEqual([
    ["hearts", 1],
    ["clubs", 1],
  ]);
  // Hearts and clubs both average 1.5. Hearts finished a mission, so it wins.
  expect(
    rank(
      [
        player(0, "clubs"),
        player(1, "clubs"),
        player(2, "hearts", "approved"),
        player(3, "hearts"),
        player(4, "spades"),
        player(5, "spades"),
      ],
      [guess(0, 4, true), guess(0, 5, true), guess(1, 2, false)]
        .slice(0, 1)
        .concat(guess(1, 5, true), guess(0, 3, false), guess(4, 0, false)),
    )[0][0],
  ).toBe("hearts");
});
test("awards share ties, skip nobody eligible and stay in order", () => {
  const all = [
    player(0, "hearts", "approved", 100),
    player(1, "hearts", "approved", 900),
    player(2, "clubs", "approved", 500),
    player(3, "spades"),
    player(4, "diamonds", "false", 999),
  ];
  const { awards, steps } = finish(all, [
    guess(3, 2, false),
    guess(4, 2, false),
    guess(0, 1, true),
  ]);
  const winners = Object.fromEntries(
    awards.map((a) => [a.key, a.winners.map((w) => w.id).sort()]),
  );
  expect(winners.ghost).toEqual([0]);
  expect(winners.disguise).toEqual([2]);
  expect(winners.theorist).toEqual([3, 4]);
  expect(winners.book).toEqual([1]);
  // The latest claim was false, so the latest approved one wins.
  expect(winners.legend).toEqual([1]);
  expect(winners.sherlock).toEqual([0]);
  expect(winners.goat).toEqual([0]);
  const sections = [...new Set(steps.map((s) => s.section))];
  expect(sections).toEqual([
    "The Debrief",
    "The House of Cards",
    "The Betrayals",
    "Hall of Fame",
    "The Royal Flush",
  ]);
  const quiet = finish(
    [0, 1, 2, 3].map((i) =>
      player(i, (["hearts", "clubs", "spades", "diamonds"] as Suit[])[i]),
    ),
    [],
  );
  expect(quiet.awards.map((a) => a.key)).toEqual(["goat"]);
  expect(JSON.stringify(quiet.steps)).toContain("Surprisingly loyal");
});

// Names, limits and types shared by the server and the browser. Nothing secret
// belongs here, because browsers can read this file.
import { Suit, suitNames, suits } from "../suits";
export const RULES = {
  changes: 1,
  guesses: 3,
  selectionMs: 10 * 60000,
  openingMs: 21000,
  correct: 2,
  wrong: -2,
  completed: 3,
  exposed: -2,
  falseClaim: -1,
  // Activity is published late, so nobody can match it to someone's phone.
  delayMs: [30000, 90000],
  teamMax: 13,
} as const;
export const ranks = "A K Q J 2 3 4 5 6 7 8 9 10".split(" ");
const rankNames: Record<string, string> = {
  A: "Ace",
  K: "King",
  Q: "Queen",
  J: "Jack",
  2: "Two",
  3: "Three",
  4: "Four",
  5: "Five",
  6: "Six",
  7: "Seven",
  8: "Eight",
  9: "Nine",
  10: "Ten",
};
export const rankName = (rank: string) => rankNames[rank] || "";
export const agentName = (rank: string, suit: string) =>
  `${rankName(rank)} of ${suits[suit as Suit]?.label || ""}`;
export type Phase =
  | "LOBBY"
  | "OPENING"
  | "MISSION_SELECTION"
  | "ACTIVE"
  | "VERIFICATION"
  | "REVEAL"
  | "COMPLETED";
export type Mission = { id: number; title: string; text: string };
export type Outcome = "" | "approved" | "incomplete" | "false";
export type Message = {
  id: string;
  text: string;
  suit?: string;
  kind: string;
};
export const teamOrder = suitNames;

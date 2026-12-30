export const templates = {
  accepted: [
    "has accepted their assignment.",
    "is officially undercover.",
    "has received their orders.",
    "is ready to play.",
  ],
  changed: [
    "has reconsidered their assignment.",
    "has requested a new mission.",
    "has changed plans.",
    "didn't like their first assignment.",
  ],
  claimed: [
    "claims to have completed their mission.",
    "says the job is done.",
    "has submitted a completion claim.",
    "is awaiting verification.",
  ],
  accused: [
    "has accused someone.",
    "has a theory.",
    "has made a bold move.",
    "thinks they've figured someone out.",
    "is connecting the dots.",
    "has identified a suspect.",
  ],
  final: [
    "has used their final guess.",
    "is officially out of guesses.",
    "has made their last move.",
  ],
};
export type Kind = keyof typeof templates;
// Never says which card a latecomer got, since the room can see them arrive.
export const arrivals = [
  "A new agent has entered the room.",
  "Someone arrived late. Convenient.",
  "There's a new face at the party. Watch them.",
];
export const accusationsMade: Record<number, string> = {
  5: "Five accusations have been made.",
  10: "Ten accusations have been made.",
  20: "Twenty accusations have been recorded.",
  40: "Forty accusations have been recorded.",
};
export const accusationsReceived: Record<number, string> = {
  3: "Someone has attracted three accusations.",
  5: "Someone has been accused five times.",
};
export const deadlines: [number, string][] = [
  [30, "30 minutes remaining."],
  [15, "15 minutes remaining."],
  [5, "Five minutes remaining."],
  [1, "One minute remaining. Last chance to make a move."],
];

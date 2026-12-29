// Shapes are centred on 0,0 and about 100 units tall.
export const suits = {
  hearts: {
    label: "Hearts",
    color: "#d5261c",
    path: "M0 46C-62 6-52-46-24-46C-9-46 0-35 0-25C0-35 9-46 24-46C52-46 62 6 0 46Z",
  },
  spades: {
    label: "Spades",
    color: "#1f2a5c",
    path: "M0-50C10-26 48-6 48 18C48 37 21 42 6 24C7 36 12 45 20 50L-20 50C-12 45-7 36-6 24C-21 42-48 37-48 18C-48-6-10-26 0-50Z",
  },
  diamonds: {
    label: "Diamonds",
    color: "#c34a0a",
    path: "M0-52C8-32 24-14 40 0C24 14 8 32 0 52C-8 32-24 14-40 0C-24-14-8-32 0-52Z",
  },
  clubs: {
    label: "Clubs",
    color: "#58671a",
    path: "M-6 20A22 22 0 1 1-20-10A22 22 0 1 1 20-10A22 22 0 1 1 6 20C7 34 12 44 20 50L-20 50C-12 44-7 34-6 20Z",
  },
};
export type Suit = keyof typeof suits;
export const suitNames = Object.keys(suits) as Suit[];
export const isSuit = (value: unknown): value is Suit =>
  typeof value === "string" && Object.hasOwn(suits, value);
// Keeps a party's teams even: a suit closes once it is 2 or more guests ahead
// of the smallest team. The smallest team is always open.
export function openSuits(counts: Partial<Record<Suit, number>>) {
  const size = (suit: Suit) => counts[suit] || 0;
  const smallest = Math.min(...suitNames.map(size));
  return suitNames.filter((suit) => size(suit) < smallest + 2);
}

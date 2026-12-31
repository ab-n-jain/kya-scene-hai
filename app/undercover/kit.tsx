// Artwork from the crayon edition of the Undercover UI kit. The cards, icons
// and textures are files in public/undercover.
import { Suit } from "../suits";
export const look: Record<Suit, { ink: string; face: string; path: string }> = {
  hearts: {
    ink: "#ac4435",
    face: "#f2c5bd",
    path: "M0 26L-23 3Q-34-13-20-23Q-8-29 0-15Q10-31 22-22Q34-13 23 3Z",
  },
  spades: {
    ink: "#41465e",
    face: "#ccd3e2",
    path: "M0-30L24-3Q34 18 13 19L5 14L12 27H-12L-5 14Q-28 27-27 1Z",
  },
  diamonds: { ink: "#994c2d", face: "#f6dfae", path: "M0-30L24 0L0 30L-24 0Z" },
  clubs: {
    ink: "#61652e",
    face: "#e1e4b9",
    path: "M-7 14Q-25 26-27 7Q-27-6-13-6Q-24-28 0-29Q23-27 13-6Q28-6 27 8Q24 26 6 14L12 27H-12Z",
  },
};
export const star = "M0-28L7-7L28-7L12 7L19 28L0 14L-21 28L-12 5L-28-9L-7-9Z";
export const art = (name: string) => `/undercover/${name}.webp`;
export type IconName =
  | "awards"
  | "back"
  | "chip"
  | "close"
  | "conceal"
  | "gun"
  | "history"
  | "home"
  | "investigate"
  | "mission"
  | "play"
  | "time"
  | "verified";
// Decoration only. The button or text beside it says what it means.
export function Icon({
  name,
  size,
  className = "",
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <img
      src={art("icon-" + name)}
      width={size}
      height={size}
      className={"uc-icon " + className}
      alt=""
      draggable={false}
    />
  );
}
